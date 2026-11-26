import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { siftDirectory } from '../support/search-datasets'

interface HnswRun {
  readonly dataset: string
  readonly rows: readonly { readonly p95Ms: number }[]
}

const PROCESSES = 3
const directory = siftDirectory(process.argv)
const scratch = mkdtempSync(join(tmpdir(), 'nearest-neighbors-hnsw-'))

const runs = Array.from({ length: PROCESSES }, (_, run) => {
  const out = join(scratch, `${run}.json`)
  const { exitCode } = Bun.spawnSync(
    [
      'bun',
      '--conditions=@knotkit/source',
      Bun.fileURLToPath(new URL('hnsw-search.ts', import.meta.url)),
      ...(directory === undefined ? [] : ['--sift', directory]),
      '--out',
      out,
    ],
    { stdout: 'inherit', stderr: 'inherit' },
  )

  if (exitCode !== 0) {
    throw new Error(`The HNSW benchmark process exited with code ${exitCode}`)
  }

  const recorded: HnswRun = JSON.parse(readFileSync(out, 'utf8'))

  return recorded
})

const [first] = runs
const results = {
  ...first,
  statistic: 'p95 milliseconds over the held-out queries, one value per fresh process',
  rows: first.rows.map((row, index) => ({ ...row, p95Ms: runs.map(({ rows }) => rows[index].p95Ms) })),
}
writeFileSync(new URL(`results/hnsw-${first.dataset}.json`, import.meta.url), `${JSON.stringify(results, null, 2)}\n`)
