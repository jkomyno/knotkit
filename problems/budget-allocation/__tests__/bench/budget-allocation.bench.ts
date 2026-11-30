import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import {
  type AllocationSolver,
  Budget,
  GAIN_HEAP_PRESETS,
  branchAndBoundAllocation,
  greedyAllocation,
  lazyGreedyAllocation,
  stochasticGreedyAllocation,
} from 'src'
import { budgets, exactBudgets, loadExactFixtures, loadFixtures } from '../support/instances'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const iterations = { iterations: 30, time: 0, warmupIterations: 5, warmupTime: 0 }
const fixtures = loadFixtures()

for (const fixture of fixtures) {
  const instance = fixture.load()

  for (const budget of budgets) {
    benchmark(`solvers (instance = ${fixture.name}, budget = ${budget})`, async ({ bench }) => {
      const solvers: [string, () => AllocationSolver][] = [
        ['greedy', () => greedyAllocation],
        ['lazy-greedy', () => lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary)],
        ['stochastic-greedy', () => stochasticGreedyAllocation(splitmix32(20261119))],
      ]
      const rows = solvers.map(([name, create]) => {
        const { evaluations } = create()(instance, budget)

        return bench(`${name} (${evaluations} evaluations)`, () => {
          sink[0] = create()(instance, budget).value
        })
      })

      await bench.compare(...rows, iterations)
    })
  }

  benchmark(`lazyGreedyAllocation heaps (instance = ${fixture.name}, budget = 300)`, async ({ bench }) => {
    const budget = Budget.make(300)
    const rows = Object.entries(GAIN_HEAP_PRESETS).map(([name, createHeap]) => {
      const solve = lazyGreedyAllocation(createHeap)

      return bench(name, () => {
        sink[0] = solve(instance, budget).value
      })
    })

    await bench.compare(...rows, iterations)
  })

  benchmark(`greedyAllocation graph layouts (instance = ${fixture.name}, budget = 75)`, async ({ bench }) => {
    const budget = Budget.make(75)
    const rows = (['compressed-sparse-row', 'adjacency-list'] as const).map((layout) => {
      const stored = fixture.load(layout)

      return bench(layout, () => {
        sink[0] = greedyAllocation(stored, budget).value
      })
    })

    await bench.compare(...rows, iterations)
  })
}

const [saturating] = loadExactFixtures()
const exactInstance = saturating.load()
const searchIterations = { iterations: 10, time: 0, warmupIterations: 2, warmupTime: 0 }

for (const budget of exactBudgets) {
  benchmark(`exact search (instance = ${saturating.name}, budget = ${budget})`, async ({ bench }) => {
    const solvers: [string, AllocationSolver][] = [
      ['greedy', greedyAllocation],
      ['lazy-greedy', lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary)],
      ['stochastic-greedy (seed 42)', (instance, units) => stochasticGreedyAllocation(splitmix32(42))(instance, units)],
      ['branch-and-bound', branchAndBoundAllocation()],
    ]
    const rows = solvers.map(([name, solve]) => {
      const { evaluations } = solve(exactInstance, budget)

      return bench(`${name} (${evaluations} evaluations)`, () => {
        sink[0] = solve(exactInstance, budget).value
      })
    })

    await bench.compare(...rows, searchIterations)
  })
}
