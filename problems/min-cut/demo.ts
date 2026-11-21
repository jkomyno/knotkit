import { splitmix32 } from 'knotkit/prng'
import type { Demo } from '../../scripts/demos/types'
import { FailureProbability, estimateKargerSteinTrials, estimateKargerTrials, graphFromEdges, kargerStein } from './src'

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

    return {
      summary: [
        `The four-cycle has a cut of ${result.cutSize} edges (Karger–Stein with seed 42).`,
        `At 512 vertices the documented bounds give ${estimateKargerTrials(512, failure)} classic trials`,
        `and ${estimateKargerSteinTrials(512, failure)} Karger–Stein runs for at most 0.1% failure.`,
      ],
      figures: [
        {
          id: 'trial-bounds',
          plots: [
            {
              title: 'Trial budgets at 0.1% failure',
              xLabel: 'Vertices',
              yLabel: 'Independent trials (bound)',
              xScale: 'log',
              yScale: 'log',
              series: [
                { label: 'Karger', x: sizes, y: sizes.map((size) => estimateKargerTrials(size, failure)) },
                { label: 'Karger–Stein', x: sizes, y: sizes.map((size) => estimateKargerSteinTrials(size, failure)) },
              ],
            },
          ],
        },
      ],
    }
  },
}
