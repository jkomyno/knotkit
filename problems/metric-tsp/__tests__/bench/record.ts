import { readFileSync, writeFileSync } from 'node:fs'
import { arch, cpus, release, type } from 'node:os'

interface VitestReport {
  readonly testResults: readonly {
    readonly assertionResults: readonly {
      readonly benchmarks: readonly {
        readonly name: string
        readonly tasks: readonly { readonly name: string; readonly latency: { readonly p50: number } }[]
      }[]
    }[]
  }[]
}

const PROCESSES = 3
const root = new URL('../../', import.meta.url)
const report = Bun.fileURLToPath(new URL('build/bench.json', root))

const runs = Array.from({ length: PROCESSES }, () => {
  const { exitCode } = Bun.spawnSync(['bun', '--bun', 'run', 'bench', '--reporter=json', `--outputFile=${report}`], {
    cwd: Bun.fileURLToPath(root),
    stdout: 'inherit',
    stderr: 'inherit',
  })

  if (exitCode !== 0) {
    throw new Error(`The benchmark process exited with code ${exitCode}`)
  }

  const { testResults }: VitestReport = JSON.parse(readFileSync(report, 'utf8'))

  return new Map(
    testResults.flatMap(({ assertionResults }) =>
      assertionResults.flatMap(({ benchmarks }) =>
        benchmarks.flatMap(({ name, tasks }) =>
          tasks.map((task) => [`${name} > ${task.name}`, task.latency.p50] as const),
        ),
      ),
    ),
  )
})

const results = {
  command: 'bun run bench:record',
  runtime: `Bun ${Bun.version}`,
  machine: `${cpus()[0].model} · ${type()} ${release()} ${arch()}`,
  statistic: 'p50 milliseconds, one value per fresh process',
  rows: [...runs[0].keys()].map((name) => ({ name, p50: runs.map((run) => run.get(name)) })),
}
writeFileSync(new URL('results.json', import.meta.url), `${JSON.stringify(results, null, 2)}\n`)
