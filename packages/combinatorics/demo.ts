import {
  bellNumber,
  binomialCoefficient,
  combinationCursor,
  combinations,
  factorial,
  logBellNumber,
  logBinomialCoefficient,
  logFactorial,
  nextCombination,
  nextPermutation,
  nextTuple,
} from 'knotkit/combinatorics'
import type { Demo } from '../../scripts/demos/types'

const BUDGET = 10n ** 9n
const SCALE = [
  { value: 1e3, label: '1 thousand' },
  { value: 1e6, label: '1 million' },
  { value: 1e9, label: '1 billion' },
  { value: 1e12, label: '1 trillion' },
  { value: 1e15, label: '1 quadrillion' },
  { value: 1e18, label: '1 quintillion' },
]

interface StepWork {
  readonly mean: number
  readonly worst: number
}

function stepWork(start: readonly number[], step: (current: number[]) => boolean): StepWork {
  const current = [...start]

  let steps = 0
  let written = 0
  let worst = 0

  for (let previous = [...current]; step(current); previous = [...current]) {
    const changed = current.reduce((count, value, position) => count + (value === previous[position] ? 0 : 1), 0)

    steps += 1
    written += changed
    worst = Math.max(worst, changed)
  }

  return { mean: steps === 0 ? 0 : written / steps, worst }
}

function countSteps(cursor: { readonly step: () => boolean }): number {
  let steps = 0

  while (cursor.step()) {
    steps += 1
  }

  return steps
}

function firstPast(x: readonly number[], count: (n: number) => bigint): number | undefined {
  return x.find((n) => count(n) > BUDGET)
}

export const demo: Demo = {
  title: 'Counting search spaces',
  context: 'Count arrangements and groups of items. Log counts let you compare their growth as the inputs get larger.',
  build: () => {
    const x = Array.from({ length: 19 }, (_, index) => index + 2)
    const last = x[x.length - 1]
    const permutationsPast = firstPast(x, factorial)
    const partitionsPast = firstPast(x, bellNumber)
    const subsetsPast = firstPast(x, (n) => binomialCoefficient(n, Math.floor(n / 2)))
    const budget = SCALE.find(({ value }) => value === Number(BUDGET))?.label ?? BUDGET.toLocaleString('en-US')
    const combinationWork = x.map((n) => {
      const chosen = Math.floor(n / 2)

      return stepWork(
        Array.from({ length: chosen }, (_, index) => index),
        (current) => nextCombination(current, n),
      )
    })
    const lastWork = combinationWork[combinationWork.length - 1]
    const permuted = x.filter((n) => n <= 10)
    const permutationWork = permuted.map((n) =>
      stepWork(
        Array.from({ length: n }, (_, index) => index),
        nextPermutation,
      ),
    )
    const lastPermutationWork = permutationWork[permutationWork.length - 1]
    const tupleWork = x.map((m) => {
      const radices = Array.from({ length: m }, () => 2)

      return stepWork(
        radices.map(() => 0),
        (digits) => nextTuple(digits, radices),
      )
    })
    const lastTupleWork = tupleWork[tupleWork.length - 1]
    const crossing = (past: number | undefined): string => (past === undefined ? `over ${last}` : String(past))

    return {
      summary: [
        `20 items give ${factorial(20)} permutations, ${bellNumber(20)} partitions, or ${binomialCoefficient(20, 10)} subsets of size 10.`,
        'Use the exact BigInt functions for counts and the log functions when you only need their magnitude.',
        `nextCombination visits those ${binomialCoefficient(20, 10)} subsets in place, changing ${lastWork.mean.toFixed(2)} positions per step on average and at most ${lastWork.worst}.`,
        `combinationCursor(20, 10) steps through the same ${countSteps(combinationCursor(20, 10)) + 1} subsets with its arguments checked once, not on every step.`,
        `nextPermutation visits all ${factorial(permuted[permuted.length - 1])} orderings of ${permuted[permuted.length - 1]} items, changing ${lastPermutationWork.mean.toFixed(2)} positions per step on average.`,
        `nextTuple counts through all ${2 ** last} binary tuples of ${last} digits, changing ${lastTupleWork.mean.toFixed(2)} positions per step on average.`,
        `combinations(4, 2) yields ${Array.from(combinations(4, 2), (pair) => `[${pair.join(', ')}]`).join(' ')}, each a fresh array.`,
      ],
      figures: [
        {
          id: 'search-space-growth',
          plots: [
            {
              title: `Orderings pass ${budget} at ${crossing(permutationsPast)} items, partitions at ${crossing(partitionsPast)}, half-size subsets ${subsetsPast === undefined ? `not by ${last}` : `at ${subsetsPast}`}`,
              xLabel: 'Number of items',
              yLabel: 'Candidates to enumerate (log scale)',
              yScale: 'log',
              yTicks: [{ value: 2, label: '2' }, ...SCALE],
              xTicks: [2, 5, 10, 15, 20].map((value) => ({ value, label: String(value) })),
              references: [{ axis: 'y', value: Number(BUDGET), label: 'one second at 1 ns per candidate' }],
              series: [
                { label: 'Orderings, n!', x, y: x.map((n) => Math.exp(logFactorial(n))) },
                { label: 'Partitions, Bell(n)', x, y: x.map((n) => Math.exp(logBellNumber(n))) },
                {
                  label: 'Half-size subsets, C(n, n/2)',
                  x,
                  y: x.map((n) => Math.exp(logBinomialCoefficient(n, Math.floor(n / 2)))),
                },
              ],
            },
          ],
        },
        {
          id: 'successor-work',
          plots: [
            {
              title: `Each step changes under ${Math.ceil(Math.max(lastWork.mean, lastPermutationWork.mean, lastTupleWork.mean))} positions on average, while the worst step rewrites them all`,
              xLabel: 'Items, or binary digits for nextTuple (nextCombination chooses half of the items)',
              yLabel: 'Positions changed per step',
              xTicks: [2, 5, 10, 15, 20].map((value) => ({ value, label: String(value) })),
              series: [
                {
                  label: 'nextCombination worst step, k positions',
                  x,
                  y: combinationWork.map(({ worst }) => worst),
                  kind: 'step',
                  colorIndex: 5,
                },
                { label: 'nextCombination, mean', x, y: combinationWork.map(({ mean }) => mean) },
                { label: 'nextPermutation, mean', x: permuted, y: permutationWork.map(({ mean }) => mean) },
                { label: 'nextTuple, binary digits, mean', x, y: tupleWork.map(({ mean }) => mean) },
              ],
            },
          ],
        },
      ],
    }
  },
}
