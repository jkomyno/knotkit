import { bTreeOrderedMap } from 'knotkit/ordered-map'

/** A sorted map with positional reads, nearest-key lookups, an open-ended walk, and a descending walk. */
export default function example(): unknown[] {
  const scores = bTreeOrderedMap<number, string>((a, b) => a - b)

  scores.set(30, 'Ada')
  scores.set(10, 'Lin')
  scores.set(20, 'Sam')
  return [
    scores.at(1),
    scores.rank(25),
    scores.ceiling(25),
    scores.floor(25),
    Array.from(scores.entries(15)),
    Array.from(scores.entriesReverse()),
  ]
}
