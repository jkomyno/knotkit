import { splitmix32 } from 'knotkit/prng'
import type { Candidate } from '../../src'
import spec from '../../fixtures/search-pool.json'
import type { IntegerCandidate } from './subset-oracle'

export const PAIR_CANDIDATES: readonly IntegerCandidate[] = [
  { features: [1, 0], quality: 4 },
  { features: [1, 0], quality: 3 },
  { features: [0, 1], quality: 2 },
  { features: [0, 1], quality: 1 },
]

export const PAIR_PROPOSAL: readonly number[] = [0.5, 0.25, 0.125, 0.125]

export const TRIPLE_CANDIDATES: readonly IntegerCandidate[] = [
  { features: [1, 0, 0, 0], quality: 4 },
  { features: [1, 1, 0, 0], quality: 3 },
  { features: [0, 1, 1, 0], quality: 2 },
  { features: [0, 0, 1, 0], quality: 1 },
  { features: [0, 0, 0, 1], quality: 2 },
]

export interface SearchPool {
  readonly candidates: readonly Candidate[]
  readonly topics: readonly number[]
  readonly subsetSize: number
}

export interface SearchFixture {
  readonly name: string
  readonly load: () => SearchPool
}

function loadSearchPool(): SearchPool {
  const random = splitmix32(spec.seed)
  const candidates: Candidate[] = []
  const topics: number[] = []
  const centers = Array.from({ length: spec.topicCount }, () =>
    Array.from({ length: spec.dimensions }, () => 2 * random() - 1),
  )

  for (let result = 0; result < spec.resultsPerTopic; result += 1) {
    for (let topic = 0; topic < spec.topicCount; topic += 1) {
      const features = centers[topic].map((center) => center + (random() - 0.5) * 0.04)
      const quality = 1 - 0.055 * topic - 0.02 * random()

      candidates.push({ features, quality })
      topics.push(topic)
    }
  }

  return { candidates, topics, subsetSize: spec.subsetSize }
}

export function loadFixtures(): readonly SearchFixture[] {
  return [{ name: 'seeded search results', load: loadSearchPool }]
}
