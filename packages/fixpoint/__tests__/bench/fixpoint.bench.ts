import { test } from 'bun:test'
import { type Equation, type FixpointOptions, solveLeastFixpoint } from 'knotkit/fixpoint'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'

const benchmark = benchmarkTest(test)
const sink = benchmarkSink()
const length = 384
const equations = Array.from({ length }, (_, id): Equation<number, boolean> => ({
  id,
  dependencies: id + 1 < length ? [id + 1] : [],
  evaluate: id + 1 < length ? (read) => read(id + 1) : () => true,
}))
const options: FixpointOptions<number, boolean> = {
  equations,
  roots: [0],
  bottom: false,
  lessThanOrEqual: (a, b) => !a || b,
  maxEvaluations: length * 2,
}

function fullSweep(): boolean {
  const facts = new Map(equations.map(({ id }) => [id, false]))
  const read = (id: number) => facts.get(id) ?? false

  let changed: boolean

  do {
    changed = false

    for (const { id, evaluate } of equations) {
      const next = evaluate(read)

      if (next !== facts.get(id)) {
        facts.set(id, next)
        changed = true
      }
    }
  } while (changed)

  return read(0)
}

benchmark('solveLeastFixpoint (workload = dependency chain, equations = 384)', async ({ bench }) => {
  await bench.compare(
    bench('worklist', () => {
      const result = solveLeastFixpoint(options)

      sink[0] = Number(result.status === 'converged' && result.facts.get(0) === true)
    }),
    bench('full sweep', () => {
      sink[0] = Number(fullSweep())
    }),
    { iterations: 30, time: 0, warmupIterations: 10, warmupTime: 0 },
  )
})
