import { indexedSkipListOrderedMap } from 'knotkit/ordered-map'
import { splitmix32, uniformInt } from 'knotkit/prng'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function rankedQueries(): DemoResult {
  const sizes = [16, 32, 64, 128, 256, 512, 1024, 2048]
  let comparisons = 0
  const counts = sizes.map((size) => {
    const random = splitmix32(42)
    const order = (left: number, right: number): number => {
      comparisons += 1
      return left - right
    }
    const index = indexedSkipListOrderedMap<number, number>(order, random)
    for (let score = 0; score < size; score += 1) {
      index.set(score * 2, score)
    }

    const scores = [...index.entries()].map(([score]) => score)
    let linear = 0
    comparisons = 0
    for (let query = 0; query < 128; query += 1) {
      const bound = uniformInt(random, size * 2)
      let rank = 0
      for (const score of scores) {
        linear += 1
        if (score > bound) {
          break
        }
        rank += 1
      }
      if (index.rank(bound) !== rank) {
        throw new Error(`Rank mismatch for bound ${bound}`)
      }
    }
    return { comparisons: comparisons / 128, linear: linear / 128 }
  })

  return {
    summary: [
      'For each size, 128 seeded bounds count the keys at or below the bound.',
      `At 2,048 keys, average comparisons per query: ${counts.at(-1)?.comparisons.toFixed(1)} indexed, ${counts.at(-1)?.linear.toFixed(1)} for a sequential scan.`,
      'Use the indexed map for rank, positional reads, and ordered walks over changing keys.',
    ],
    figures: [
      {
        id: 'rank-comparisons',
        plots: [
          {
            title: 'Ranking a key without walking the entire prefix',
            xLabel: 'Ordered map size (keys)',
            yLabel: 'Comparisons per rank query',
            xScale: 'log',
            yScale: 'log',
            series: [
              { label: 'Indexed skip list', x: sizes, y: counts.map((result) => result.comparisons) },
              { label: 'Sequential scan', x: sizes, y: counts.map((result) => result.linear) },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Rank queries over an indexed ordered map',
  context: 'An indexed ordered map keeps keys sorted and tracks how many keys come before a bound.',
  build: rankedQueries,
}
