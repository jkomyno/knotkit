import { stringSplitBlockBloomFilter } from 'knotkit/scalar-sketch'

/** Membership with no false negatives in a fixed budget: the model picks the block count from the load. */
export default function example(): { blockCount: number; seen: boolean; unseen: boolean } {
  const filter = stringSplitBlockBloomFilter({
    expectedEntries: 10_000,
    targetFalsePositiveProbability: 0.01,
    seed: 7n,
  })

  filter.update('alpha')
  return { blockCount: filter.blockCount, seen: filter.mightContain('alpha'), unseen: filter.mightContain('omega') }
}
