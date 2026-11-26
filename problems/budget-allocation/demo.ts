import { splitmix32 } from 'knotkit/prng'
import { solveTime } from '../../scripts/demos/comparison'
import type { Demo } from '../../scripts/demos/types'
import results from './__tests__/bench/results.json' with { type: 'json' }
import { loadExactFixtures } from './__tests__/support/instances'
import {
  Budget,
  GAIN_HEAP_PRESETS,
  branchAndBoundAllocation,
  greedyAllocation,
  lazyGreedyAllocation,
  stochasticGreedyAllocation,
} from './src'

const SEEDS = 20
const count = new Intl.NumberFormat('en-US').format

function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function medianTime(group: string, solver: string): number {
  const row = results.rows.find(({ name }) => name.startsWith(`${group} > ${solver} (`))

  if (row === undefined) {
    throw new Error(`No recorded benchmark row for ${solver} in ${group}`)
  }

  return median(row.p50)
}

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
    const group = `exact search (instance = ${fixture.name}, budget = ${budget})`
    const shortfallOf = (value: number, index: number): number =>
      exact[index] === 0 ? 0 : (100 * (exact[index] - value)) / exact[index]
    const sampled = budgets.map((units, index) =>
      Array.from({ length: SEEDS }, (_, seed) =>
        shortfallOf(stochasticGreedyAllocation(splitmix32(seed))(instance, units).value, index),
      ),
    )
    const methods = [
      { method: 'Branch and bound', reach: exact, ms: medianTime(group, 'branch-and-bound') },
      {
        method: 'Full-scan greedy',
        reach: budgets.map((units) => greedyAllocation(instance, units).value),
        ms: medianTime(group, 'greedy'),
      },
      {
        method: 'Lazy greedy',
        reach: budgets.map((units) => solveLazy(instance, units).value),
        ms: medianTime(group, 'lazy-greedy'),
      },
      {
        method: 'Stochastic greedy',
        reach: budgets.map((units) =>
          median(
            Array.from(
              { length: SEEDS },
              (_, seed) => stochasticGreedyAllocation(splitmix32(seed))(instance, units).value,
            ),
          ),
        ),
        ms: medianTime(group, 'stochastic-greedy'),
      },
    ]
    const lazy = methods[2]
    const faster = count(Math.round(methods[0].ms / lazy.ms / 1000) * 1000)
    const bestReach = exact[budgets.length - 1].toFixed(2)
    const heuristics = methods.slice(1, 3).map(({ method, reach }) => ({ method, shortfall: reach.map(shortfallOf) }))
    const worst = sampled
      .map((values, index) => ({ value: Math.max(...values), index }))
      .toSorted((left, right) => right.value - left.value)[0]
    const stochasticMedian = sampled.map(median)
    const exactAt = heuristics
      .filter(({ shortfall }) => shortfall.every((value) => value === 0))
      .map(({ method }) => method)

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
                    : `${exactAt.map((method, index) => (index === 0 ? method : method.toLowerCase())).join(' and ')} ${exactAt.length === 1 ? 'is' : 'are'} optimal at all ${budgets.length} budgets`,
                xLabel: 'Budget (ad units)',
                yLabel: 'Reach below the certified best (%)',
                xTicks: [0, 4, 8, 12, 16].map((value) => ({ value, label: String(value) })),
                series: [
                  {
                    label: `Stochastic greedy, median of ${SEEDS} seeds`,
                    x: budgets,
                    y: stochasticMedian,
                    colorIndex: 2,
                  },
                  ...heuristics.map(({ method, shortfall }) => ({
                    label: method,
                    x: budgets,
                    y: shortfall,
                    colorIndex: method === 'Lazy greedy' ? 0 : 1,
                  })),
                ],
                bands: [
                  {
                    label: `Stochastic greedy, min to max over seeds 0 to ${SEEDS - 1}`,
                    x: budgets,
                    lower: sampled.map((values) => Math.min(...values)),
                    upper: sampled.map((values) => Math.max(...values)),
                    colorIndex: 2,
                  },
                ],
                legend: false,
                notes: [
                  {
                    x: budgets[budgets.length - 3],
                    y: stochasticMedian[budgets.length - 3],
                    text: `median of ${SEEDS} seeds`,
                    placement: 'above-right' as const,
                    colorIndex: 2,
                  },
                  {
                    x: budgets[worst.index],
                    y: worst.value,
                    text: `worst seed: ${worst.value.toFixed(2)}% short at ${budgets[worst.index]} units`,
                    placement: 'right' as const,
                    colorIndex: 2,
                  },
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
