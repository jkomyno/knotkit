import {
  bellNumber,
  binomialCoefficient,
  factorial,
  logBellNumber,
  logBinomialCoefficient,
  logFactorial,
} from 'knotkit/combinatorics'
import type { Demo } from '../../scripts/demos/types'

export const demo: Demo = {
  title: 'Counting search spaces',
  context: 'Count arrangements and groups of items. Log counts let you compare their growth as the inputs get larger.',
  build: () => {
    const x = Array.from({ length: 19 }, (_, index) => index + 2)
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
              title: 'Ordering, partitioning, and choosing items',
              xLabel: 'Number of items',
              yLabel: 'Count (log10)',
              series: [
                { label: 'Permutations', x, y: x.map((n) => logFactorial(n) / Math.LN10) },
                { label: 'Set partitions', x, y: x.map((n) => logBellNumber(n) / Math.LN10) },
                {
                  label: 'Subsets of size floor(n / 2)',
                  x,
                  y: x.map((n) => logBinomialCoefficient(n, Math.floor(n / 2)) / Math.LN10),
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
