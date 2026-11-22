import { splitmix32 } from 'knotkit/prng'
import { solveTime } from '../../scripts/demos/comparison'
import type { Demo } from '../../scripts/demos/types'
import { loadExactFixtures } from './__tests__/support/instances'
import {
  Budget,
  GAIN_HEAP_PRESETS,
  branchAndBoundAllocation,
  lazyGreedyAllocation,
  stochasticGreedyAllocation,
} from './src'

// saturating-0, budget 16. Median of the p50 solve times from three Bun 1.4.4 runs on an Apple M1 Pro.
const timings = { exact: 733.138104, lazy: 0.027167, stochastic: 0.0242915 }
const count = new Intl.NumberFormat('en-US').format

function countAllocations(bounds: Int32Array, budget: number): number {
  let ways = Array.from({ length: budget + 1 }, (_, units) => Number(units === 0))
  for (const bound of bounds) {
    ways = ways.map((_, units) => {
      let total = 0
      for (let used = 0; used <= Math.min(units, bound); used++) {
        total += ways[units - used]
      }
      return total
    })
  }
  return ways[budget]
}

export const demo: Demo = {
  title: 'Budget allocation',
  context: 'Split 16 ad units across 16 channels to reach a simulated audience of 160 customers.',
  build: () => {
    const [fixture] = loadExactFixtures()
    const instance = fixture.load()
    const budgets = [0, 2, 4, 6, 8, 10, 12, 14, 16].map(Budget.make)
    const budget = budgets[budgets.length - 1]
    const solveExact = branchAndBoundAllocation()
    const solveLazy = lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary)
    const exact = budgets.map((units) => {
      const result = solveExact(instance, units)
      if (!result.optimal) {
        throw new Error(`Branch and bound did not certify the optimum at budget ${units}.`)
      }
      return result.value
    })
    const methods = [
      { method: 'Branch and bound', reach: exact, ms: timings.exact },
      { method: 'Lazy greedy', reach: budgets.map((units) => solveLazy(instance, units).value), ms: timings.lazy },
      {
        method: 'Stochastic greedy',
        reach: budgets.map((units) => stochasticGreedyAllocation(splitmix32(42))(instance, units).value),
        ms: timings.stochastic,
      },
    ]
    const faster = count(Math.round(timings.exact / timings.lazy / 1000) * 1000)
    const bestReach = exact[budgets.length - 1].toFixed(2)
    const heuristics = methods.slice(1).map(({ method, reach }) => ({
      method,
      shortfall: reach.map((value, index) => (exact[index] === 0 ? 0 : (100 * (exact[index] - value)) / exact[index])),
    }))
    const exactAt = heuristics
      .filter(({ shortfall }) => shortfall.every((value) => value === 0))
      .map(({ method }) => method)
    const [worst] = heuristics
      .flatMap(({ method, shortfall }) => shortfall.map((value, index) => ({ method, value, index })))
      .toSorted((left, right) => right.value - left.value)

    return {
      summary: [
        `Same best reach (${bestReach} expected customers), about ${faster}× faster with lazy greedy.`,
        `There are ${count(countAllocations(instance.bounds, budget))} ways to spend the full budget.`,
        'Finding the best split is NP-hard. Branch and bound can take exponential time.',
      ],
      figures: [
        {
          id: 'reach-and-time',
          highlight: 'Lazy greedy',
          metrics: [
            {
              title: 'Reach at 16 units',
              plot: {
                title:
                  exactAt.length === 0
                    ? 'No heuristic matches the certified best at every budget'
                    : `${exactAt.join(' and ')} matches the certified best at all ${budgets.length} budgets`,
                xLabel: 'Budget (ad units)',
                yLabel: 'Reach below the certified best (%)',
                xTicks: [0, 4, 8, 12, 16].map((value) => ({ value, label: String(value) })),
                series: heuristics
                  .map(({ method, shortfall }) => ({
                    label: method,
                    x: budgets,
                    y: shortfall,
                    colorIndex: method === 'Lazy greedy' ? 0 : 2,
                  }))
                  .toReversed(),
                legend: false,
                notes: [
                  ...exactAt.map((method) => ({
                    x: budgets[budgets.length - 4],
                    y: 0,
                    text: `${method.toLowerCase()}: 0% at every budget`,
                    placement: 'above' as const,
                    colorIndex: 0,
                  })),
                  ...(worst.value === 0
                    ? []
                    : [
                        {
                          x: budgets[worst.index],
                          y: worst.value,
                          text: `${worst.method.toLowerCase()}: ${worst.value.toFixed(2)}% short at ${budgets[worst.index]} units`,
                          placement: 'right' as const,
                          colorIndex: 2,
                        },
                      ]),
                ],
              },
            },
            {
              title: 'Solve time at 16 units',
              unit: 'Median time (ms, log scale)',
              ticks: [0.01, 0.1, 1, 10, 100, 1000],
              scale: 'log',
            },
          ],
          rows: methods.map(({ method, reach, ms }) => {
            const value = reach[budgets.length - 1]
            return { method, values: [{ value, label: value.toFixed(2) }, solveTime(ms)] }
          }),
        },
      ],
    }
  },
}
