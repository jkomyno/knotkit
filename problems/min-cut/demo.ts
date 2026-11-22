import { splitmix32 } from 'knotkit/prng'
import type { Demo, Tick } from '../../scripts/demos/types'
import { FailureProbability, estimateKargerSteinTrials, estimateKargerTrials, graphFromEdges, kargerStein } from './src'

const count = new Intl.NumberFormat('en-US').format
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 }).format

function logTicks(values: readonly number[]): Tick[] {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const clearance = 0.22 * Math.max(1, Math.log10(high / low) / 4)
  const decades = []
  for (let power = Math.ceil(Math.log10(low)); power <= Math.floor(Math.log10(high)); power += 1) {
    const value = 10 ** power
    if (Math.log10(value / low) >= clearance && Math.log10(high / value) >= clearance) {
      decades.push(value)
    }
  }
  return [low, ...decades, high].map((value) => ({ value, label: value >= 10_000 ? compact(value) : count(value) }))
}

export const demo: Demo = {
  title: 'Global minimum cut',
  context:
    'A minimum cut removes the fewest edges needed to split a connected graph. Random contraction looks for that cut.',
  build: () => {
    const sizes = [4, 8, 16, 32, 64, 128, 256, 512]
    const failure = FailureProbability.make(0.001)
    const graph = graphFromEdges(4, [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ])
    const result = kargerStein(graph, { trials: estimateKargerSteinTrials(4, failure), random: splitmix32(42) })
    const karger = sizes.map((size) => estimateKargerTrials(size, failure))
    const recursive = sizes.map((size) => estimateKargerSteinTrials(size, failure))
    // Karger and Stein (1996): one contraction trial costs O(n²); one recursive run costs O(n² log n).
    const kargerWork = karger.map((trials, index) => trials * sizes[index] ** 2)
    const recursiveWork = recursive.map((trials, index) => trials * sizes[index] ** 2 * Math.log2(sizes[index]))
    const last = sizes.length - 1
    const trialRatio = count(Math.round(karger[last] / recursive[last]))
    const workRatio = count(Math.round(kargerWork[last] / recursiveWork[last]))
    const perDoubling = Math.round((recursive[last] - recursive[0]) / last)
    const middle = Math.floor(sizes.length / 2)

    return {
      summary: [
        `The four-cycle has a cut of ${result.cutSize} edges (Karger–Stein with seed 42).`,
        `At ${sizes[last]} vertices the documented bounds give ${karger[last]} classic trials`,
        `and ${recursive[last]} Karger–Stein runs for at most 0.1% failure.`,
      ],
      figures: [
        {
          id: 'trial-bounds',
          plots: [
            {
              title: `Trials for 0.1% failure: ${trialRatio}× apart at ${sizes[last]}`,
              xLabel: 'Vertices (log scale)',
              yLabel: 'Independent trials (upper bound)',
              xScale: 'log',
              yScale: 'log',
              yTicks: logTicks([...karger, ...recursive]),
              series: [
                { label: 'Karger', x: sizes, y: karger },
                { label: 'Karger–Stein', x: sizes, y: recursive },
              ],
              notes: [
                { x: sizes[middle], y: karger[middle], text: 'slope 2: grows as n²', placement: 'left' },
                {
                  x: sizes[middle],
                  y: recursive[middle],
                  text: `about +${perDoubling} per doubling: grows as log n`,
                  placement: 'above',
                },
              ],
            },
            {
              title: `Modeled work: ${workRatio}× apart at ${sizes[last]}`,
              xLabel: 'Vertices (log scale)',
              yLabel: 'Trials × cost per trial: n² for Karger, n² log n for Karger–Stein',
              xScale: 'log',
              yScale: 'log',
              yTicks: logTicks([...kargerWork, ...recursiveWork]),
              series: [
                { label: 'Karger', x: sizes, y: kargerWork },
                { label: 'Karger–Stein', x: sizes, y: recursiveWork },
              ],
            },
          ],
        },
      ],
    }
  },
}
