import { uint32SplitBlockBloomFilter } from 'knotkit/scalar-sketch'

/** Skip lookups for row ids that were never written; a `false` is always right. */
export default function example(): boolean[] {
  const written = uint32SplitBlockBloomFilter({ expectedEntries: 1_000, seed: 7n })

  for (const id of [3, 17, 4_096]) {
    written.update(id)
  }

  return [17, 18].map((id) => written.mightContain(id))
}
