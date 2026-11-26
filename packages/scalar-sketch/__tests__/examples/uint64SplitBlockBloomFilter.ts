import { uint64SplitBlockBloomFilter } from 'knotkit/scalar-sketch'

/** 64-bit keys stay exact as bigints; a number would round them past 2^53. */
export default function example(): boolean[] {
  const filter = uint64SplitBlockBloomFilter({ expectedEntries: 1_000, seed: 7n })

  filter.update(18_446_744_073_709_551_615n)
  return [filter.mightContain(18_446_744_073_709_551_615n), filter.mightContain(18_446_744_073_709_551_614n)]
}
