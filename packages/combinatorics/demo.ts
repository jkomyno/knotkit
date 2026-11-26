import {
  bellNumber,
  binomialCoefficient,
  factorial,
  logBellNumber,
  logBinomialCoefficient,
  logFactorial,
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
    const crossing = (past: number | undefined): string => (past === undefined ? `over ${last}` : String(past))

    return {
      summary: [
        `20 items give ${factorial(20)} permutations, ${bellNumber(20)} partitions, or ${binomialCoefficient(20, 10)} subsets of size 10.`,
        'Use the exact BigInt functions for counts and the log functions when you only need their magnitude.',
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
      ],
    }
  },
}
