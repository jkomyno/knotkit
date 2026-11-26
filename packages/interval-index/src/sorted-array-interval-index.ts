import type { Order } from 'knotkit/heap'
import { assertInterval, assertUnmodified, createEntry, maxKey } from './internal/validation'
import type { IntervalEntry, IntervalIndex, IntervalInput } from './interval-index'

/** First index in [low, high) whose element satisfies a monotone predicate, or high when none does. */
function firstIndex(low: number, high: number, satisfied: (index: number) => boolean): number {
  let lo = low
  let hi = high

  while (lo < hi) {
    const middle = (lo + hi) >>> 1

    if (satisfied(middle)) {
      hi = middle
    } else {
      lo = middle + 1
    }
  }

  return lo
}

/**
 * Create an interval index backed by one array of entries sorted by `(start, id)` and a parallel array whose i-th key
 * is the largest `end` among the first i + 1 entries, plus a map from id to entry.
 *
 * Construction from n initial entries takes O(n log n) time. An `add` whose start sorts at or after the last stored
 * start appends in O(1) amortized time; any other `add` takes O(1). A successful `delete` takes amortized O(1), compacting in O(n) when half the
 * entries have been deleted. Both operations leave the query index to
 * be rebuilt by the next query or walk, in O(n log n) after an out-of-order `add` and O(n) after deletions alone.
 * `has` and `get` take O(1). A settled `atPoint` or `overlapping` takes O(log n + m) time, where m counts the entries
 * between the first one whose running maximum end reaches the query start and the last one starting at or before the
 * query end; m is at least the k entries reported and at most n. A full walk takes O(n). Space is O(n).
 *
 * @throws {IntervalIndexInvalidInputError} With `INVALID_INTERVAL` when an initial entry's start sorts after its end.
 */
export function sortedArrayIntervalIndex<K, V>(
  order: Order<K>,
  initialEntries?: Iterable<IntervalInput<K, V>>,
): IntervalIndex<K, V> {
  const byId = new Map<number, IntervalEntry<K, V>>()

  let sorted: IntervalEntry<K, V>[] = []
  let prefixMaxEnd: K[] = []
  let unsorted = false
  let needsRebuild = false

  let nextId = 0
  let revision = 0

  function compareEntries(left: IntervalEntry<K, V>, right: IntervalEntry<K, V>): number {
    return order(left.start, right.start) || left.id - right.id
  }

  function pushPrefixMaxEnd(end: K): void {
    const length = prefixMaxEnd.length

    prefixMaxEnd.push(length === 0 ? end : maxKey(order, prefixMaxEnd[length - 1], end))
  }

  function rebuildPrefixMaxEnd(): void {
    prefixMaxEnd = []

    for (const entry of sorted) {
      pushPrefixMaxEnd(entry.end)
    }
  }

  function settle(): void {
    if (!unsorted && !needsRebuild) {
      return
    }

    if (sorted.length > byId.size) {
      sorted = sorted.filter((entry) => byId.has(entry.id))
    }

    if (unsorted) {
      sorted.sort(compareEntries)
    }

    rebuildPrefixMaxEnd()
    needsRebuild = false
    unsorted = false
  }

  function append(entry: IntervalEntry<K, V>): void {
    byId.set(entry.id, entry)
    const last = sorted.at(-1)

    sorted.push(entry)

    if (last && order(last.start, entry.start) > 0) {
      unsorted = true
    }

    if (!unsorted && !needsRebuild) {
      pushPrefixMaxEnd(entry.end)
    }
  }

  function add(start: K, end: K, value: V): number {
    const entry = createEntry(order, nextId, start, end, value)

    nextId++
    append(entry)
    revision++
    return entry.id
  }

  function deleteId(id: number): boolean {
    if (!byId.delete(id)) {
      return false
    }

    needsRebuild = byId.size > 0

    if (byId.size === 0) {
      sorted = []
      prefixMaxEnd = []
      unsorted = false
    } else if (sorted.length >= 2 * byId.size) {
      // Enough entries have been deleted to pay for a linear compaction. Leave sorting to the next walk.
      sorted = sorted.filter((entry) => byId.has(entry.id))
      prefixMaxEnd = []
    }

    revision++
    return true
  }

  // Entries past `stop` start after the query end. Entries before `begin` all end before the query start, because
  // the running maximum end up to them does.
  function walk(bounds: readonly [start: K, end: K] | undefined): IterableIterator<IntervalEntry<K, V>> {
    settle()
    const expected = revision
    const items = sorted

    let stop = items.length
    let index = 0

    if (bounds) {
      const maxEnds = prefixMaxEnd

      stop = firstIndex(0, items.length, (at) => order(items[at].start, bounds[1]) > 0)
      index = firstIndex(0, stop, (at) => order(maxEnds[at], bounds[0]) >= 0)
    }

    function* steps(): IterableIterator<IntervalEntry<K, V>> {
      while (true) {
        assertUnmodified(expected, revision)

        if (index >= stop) {
          return
        }

        const entry = items[index]

        index++

        if (!bounds || order(bounds[0], entry.end) <= 0) {
          yield entry
        }
      }
    }

    return steps()
  }

  function entries(): IterableIterator<IntervalEntry<K, V>> {
    return walk(undefined)
  }

  if (initialEntries) {
    for (const [start, end, value] of initialEntries) {
      const entry = createEntry(order, nextId, start, end, value)

      nextId++
      byId.set(entry.id, entry)
      sorted.push(entry)
    }

    unsorted = true
    settle()
  }

  return {
    kind: 'sorted-array',
    get size() {
      return byId.size
    },
    add,
    delete: deleteId,
    has: (id) => byId.has(id),
    get: (id) => byId.get(id),
    atPoint: (point) => walk([point, point]),
    overlapping(start, end) {
      assertInterval(order, start, end)
      return walk([start, end])
    },
    entries,
    [Symbol.iterator]: entries,
    clear() {
      if (byId.size === 0) {
        return
      }

      byId.clear()
      sorted = []
      prefixMaxEnd = []
      unsorted = false
      needsRebuild = false
      revision++
    },
  }
}
