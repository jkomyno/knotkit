import { readFileSync } from 'node:fs'
import { splitmix32 } from 'knotkit/prng'
import { solveTime } from '../../scripts/demos/comparison'
import type { Demo } from '../../scripts/demos/types'
import {
  METRIC_TSP_GRAPH_PRESETS,
  closestInsertion,
  farthestInsertion,
  heldKarp,
  metricTspInstance,
  mstWalk,
  parseTsplib,
} from './src'

// ulysses16. Median of the p50 solve times from three Bun 1.4.4 runs on an Apple M1 Pro.
const timings = { exact: 12.4630625, farthest: 0.002333, closest: 0.002292, tree: 0.002583 }
const count = new Intl.NumberFormat('en-US').format

export const demo: Demo = {
  title: 'Metric traveling salesperson',
  context: 'Find the shortest round trip through the 16 cities in the ulysses16 benchmark.',
  build: () => {
    const fixture = readFileSync(new URL('./fixtures/ulysses16.tsp', import.meta.url), 'utf8')
    const instance = metricTspInstance({
      ...parseTsplib(fixture),
      graph: METRIC_TSP_GRAPH_PRESETS['compressed-sparse-row'],
    })
    const best = heldKarp(instance).length
    const methods = [
      { method: 'Held–Karp (exact)', length: best, ms: timings.exact },
      {
        method: 'Farthest insertion',
        length: farthestInsertion(instance, { random: splitmix32(42) }).length,
        ms: timings.farthest,
      },
      {
        method: 'Closest insertion',
        length: closestInsertion(instance, { random: splitmix32(42) }).length,
        ms: timings.closest,
      },
      { method: 'Tree walk (MST)', length: mstWalk(instance).length, ms: timings.tree },
    ]
    const faster = count(Math.round(timings.exact / timings.farthest / 100) * 100)

    return {
      summary: [
        `Farthest insertion matches the shortest tour of ${count(best)} units about ${faster}× faster.`,
        'Held–Karp takes O(n² · 2ⁿ) time. Insertion takes O(n²) and can give longer tours.',
      ],
      figures: [
        {
          id: 'distance-and-time',
          metrics: [
            { title: 'Extra distance', unit: 'Distance above shortest tour (%)', ticks: [0, 5, 10, 15] },
            {
              title: 'Time per solve',
              unit: 'Median time (ms, log scale)',
              ticks: [0.001, 0.01, 0.1, 1, 10, 100],
              scale: 'log',
            },
          ],
          rows: methods.map(({ method, length, ms }) => {
            const value = (100 * (length - best)) / best
            return { method, values: [{ value, label: `${value.toFixed(2)}%` }, solveTime(ms)] }
          }),
        },
      ],
    }
  },
}
