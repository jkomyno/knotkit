// Record a problem's benchmark p50s across fresh processes, from the record line each comparison prints.
// Run from the problem directory: `bun run bench:record`.
import { writeFileSync } from 'node:fs'
import { arch, cpus, release, type } from 'node:os'
import { BENCHMARK_RECORD_PREFIX } from 'knotkit/testing'
import { z } from 'zod/mini'

const PROCESSES = 3

let recordSchema: z.ZodMiniType<{ title: string; tasks: { name: string; p50: number }[] }> | undefined

function parseRecord(line: string) {
  recordSchema ??= z.object({
    title: z.string(),
    tasks: z.array(z.object({ name: z.string(), p50: z.number() })),
  })

  return recordSchema.parse(JSON.parse(line.slice(BENCHMARK_RECORD_PREFIX.length)))
}

const runs = Array.from({ length: PROCESSES }, () => {
  const { exitCode, stdout } = Bun.spawnSync(['bun', 'run', 'bench'], { stdout: 'pipe', stderr: 'inherit' })
  const lines = stdout.toString().split('\n')

  if (exitCode !== 0) {
    throw new Error(`The benchmark process exited with code ${exitCode}`)
  }

  const rows = new Map<string, number>()

  for (const line of lines) {
    if (!line.startsWith(BENCHMARK_RECORD_PREFIX)) {
      console.log(line)
      continue
    }

    const { title, tasks } = parseRecord(line)

    for (const task of tasks) {
      rows.set(`${title} > ${task.name}`, task.p50)
    }
  }

  return rows
})

// A benchmark that reported nothing, or a different set of rows in one process, would record nulls and NaN instead of
// failing. Name the drift here, where the process that produced it is still known.
const names = [...(runs[0]?.keys() ?? [])]

if (names.length === 0) {
  throw new Error(`No process printed a ${BENCHMARK_RECORD_PREFIX.trim()} record; check the bench script`)
}

for (const [index, run] of runs.entries()) {
  const missing = names.filter((name) => !run.has(name))

  if (missing.length !== 0) {
    throw new Error(`Process ${index + 1} did not report ${missing.join(', ')}`)
  }
}

const results = {
  command: 'bun run bench:record',
  runtime: `Bun ${Bun.version}`,
  machine: `${cpus()[0]?.model} · ${type()} ${release()} ${arch()}`,
  statistic: 'p50 milliseconds, one value per fresh process',
  rows: names.map((name) => ({ name, p50: runs.map((run) => run.get(name)) })),
}

writeFileSync('__tests__/bench/results.json', `${JSON.stringify(results, null, 2)}\n`)
