import { indexedSkipListOrderedMap } from 'knotkit/ordered-map'

/** A sorted map with positional reads: the median by index, a rank, and a key range. */
export default function example(): unknown[] {
  const scores = indexedSkipListOrderedMap<number, string>((a, b) => a - b)

  scores.set(30, 'Ada')
  scores.set(10, 'Lin')
  scores.set(20, 'Sam')
  return [scores.at(1), scores.rank(25), Array.from(scores.entries(10, 30))]
}
