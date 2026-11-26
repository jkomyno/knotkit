import type { Order } from 'knotkit/heap'
import type { IntervalEntry } from '../../../src'

/** The brute-force oracle: every entry by id, filtered and sorted by (start, id) on each read. */
export interface ReferenceIntervalIndex<K, V> {
  readonly entries: Map<number, IntervalEntry<K, V>>
  nextId: number
  readonly sorted: () => IntervalEntry<K, V>[]
  readonly overlapping: (start: K, end: K) => IntervalEntry<K, V>[]
}

export function referenceIntervalIndex<K, V>(order: Order<K>): ReferenceIntervalIndex<K, V> {
  const entries = new Map<number, IntervalEntry<K, V>>()
  const sorted = () => [...entries.values()].toSorted((a, b) => order(a.start, b.start) || a.id - b.id)

  return {
    entries,
    nextId: 0,
    sorted,
    overlapping: (start, end) =>
      sorted().filter((entry) => order(entry.start, end) <= 0 && order(start, entry.end) <= 0),
  }
}
