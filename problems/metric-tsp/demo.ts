import { readFileSync } from 'node:fs'
import { splitmix32 } from 'knotkit/prng'
import { solveTime } from '../../scripts/demos/comparison'
import type { Demo } from '../../scripts/demos/types'
import results from './__tests__/bench/results.json' with { type: 'json' }
import {
  METRIC_TSP_GRAPH_PRESETS,
  closestInsertion,
  farthestInsertion,
  heldKarp,
  metricTspInstance,
  mstWalk,
  parseTsplib,
} from './src'

function medianTime(name: string): number {
  const row = results.rows.find((candidate) => candidate.name === name)

  if (row === undefined) {
    throw new Error(`No recorded benchmark row is named ${name}`)
  }

  const sorted = row.p50.toSorted((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const timings = {
  exact: medianTime(
    'heldKarp (instance = burma14, n = 14; instance = ulysses16, n = 16) > exact solve at two vertex counts > held-karp (n = 16)',
  ),
  farthest: medianTime('demo heuristics on ulysses16 > farthest insertion'),
  closest: medianTime('demo heuristics on ulysses16 > closest insertion'),
  tree: medianTime('demo heuristics on ulysses16 > mst walk'),
}
const [processor] = results.machine.split(' · ')
const count = new Intl.NumberFormat('en-US').format
const SEEDS = 200
const COLUMN_HEIGHT = 0.9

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
      { method: 'Held–Karp (exact)', solve: () => best, ms: timings.exact, colorIndex: 5 },
      {
        method: 'Farthest insertion',
        solve: (seed: number) => farthestInsertion(instance, { random: splitmix32(seed) }).length,
        ms: timings.farthest,
        colorIndex: 0,
      },
      {
        method: 'Closest insertion',
        solve: (seed: number) => closestInsertion(instance, { random: splitmix32(seed) }).length,
        ms: timings.closest,
        colorIndex: 1,
      },
      { method: 'Tree walk (MST)', solve: () => mstWalk(instance).length, ms: timings.tree, colorIndex: 2 },
    ].map((method) => ({
      ...method,
      extra: Array.from({ length: SEEDS }, (_, seed) => (100 * (method.solve(seed) - best)) / best),
    }))
    const faster = count(Math.round(timings.exact / timings.farthest / 100) * 100)
    const farthest = methods[1]
    const optimalStarts = farthest.extra.filter((value) => value === 0).length
    const farthestWorst = Math.max(...farthest.extra)
    const row = (index: number): number => methods.length - 1 - index
    const ticks = methods.flatMap(({ method, extra, colorIndex }, index) => {
      const tallies = new Map<number, number>()

      for (const value of extra) {
        tallies.set(value, (tallies.get(value) ?? 0) + 1)
      }

      return [...tallies].map(([value, tally]) => {
        const half = ((tally / SEEDS) * COLUMN_HEIGHT) / 2

        return {
          label: `${method} ${value}`,
          x: [value, value],
          y: [row(index) - half, row(index) + half],
          kind: 'step' as const,
          colorIndex,
        }
      })
    })

    return {
      summary: [
        `From seed 42, farthest insertion ${farthest.solve(42) === best ? 'matches' : 'trails'} the shortest tour of ${count(best)} units about ${faster}× faster.`,
        `Across ${SEEDS} seeds, farthest insertion finds it ${optimalStarts} times and is never more than ${farthestWorst.toFixed(2)}% longer.`,
        'Held–Karp takes O(n² · 2ⁿ) time. Insertion takes O(n²) and can give longer tours.',
      ],
      figures: [
        {
          id: 'distance-and-time',
          plots: [
            {
              title: `On ulysses16, farthest insertion is optimal from ${optimalStarts} of ${SEEDS} seeds`,
              xLabel: `Tour length above the shortest, ${count(best)} units (%); tick height is the share of seeds`,
              yLabel: `Solver, median p50 solve time (${processor}, ${results.runtime})`,
              series: ticks,
              legend: false,
              yLimits: [-0.5, methods.length - 0.5],
              yTicks: methods.map(({ method, ms }, index) => ({
                value: row(index),
                label: `${method}, ${solveTime(ms).label}`,
              })),
              notes: [
                { x: 0, y: row(0), text: 'exact reference, the same tour for every seed', placement: 'right' },
                {
                  x: methods[3].extra[0],
                  y: row(3),
                  text: `no seed: one tour, +${methods[3].extra[0].toFixed(2)}%`,
                  placement: 'left',
                },
                {
                  x: farthestWorst,
                  y: row(1),
                  text: `${optimalStarts} at +0%, none above +${farthestWorst.toFixed(2)}%`,
                  placement: 'right',
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
