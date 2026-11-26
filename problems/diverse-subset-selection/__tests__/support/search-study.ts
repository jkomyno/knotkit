import { splitmix32 } from 'knotkit/prng'
import { sampleIndices } from 'knotkit/sampling'
import { greedyDeterminantSubset, type Candidate } from '../../src'
import type { SearchPool } from './fixtures'

export const UNIFORM_SEED = 23_773
export const UNIFORM_RUNS = 4_096

export interface SelectionMetrics {
  readonly topicCount: number
  readonly totalQuality: number
}

export function topQualitySubset(candidates: readonly Candidate[], subsetSize: number): readonly number[] {
  return candidates
    .map(({ quality }, index) => ({ quality, index }))
    .toSorted((a, b) => b.quality - a.quality || a.index - b.index)
    .slice(0, subsetSize)
    .map(({ index }) => index)
}

function metrics(pool: SearchPool, indices: readonly number[]): SelectionMetrics {
  return {
    topicCount: new Set(indices.map((index) => pool.topics[index])).size,
    totalQuality: indices.reduce((total, index) => total + pool.candidates[index].quality, 0),
  }
}

export function measureSearch(pool: SearchPool): Readonly<Record<string, SelectionMetrics>> {
  const { candidates, subsetSize } = pool
  const random = splitmix32(UNIFORM_SEED)

  let topicCount = 0
  let totalQuality = 0

  for (let run = 0; run < UNIFORM_RUNS; run += 1) {
    const measured = metrics(pool, sampleIndices(random, candidates.length, subsetSize))

    topicCount += measured.topicCount
    totalQuality += measured.totalQuality
  }

  return {
    'top quality': metrics(pool, topQualitySubset(candidates, subsetSize)),
    uniform: { topicCount: topicCount / UNIFORM_RUNS, totalQuality: totalQuality / UNIFORM_RUNS },
    'greedy determinant': metrics(pool, greedyDeterminantSubset(candidates, subsetSize).indices),
  }
}
