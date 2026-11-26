import { mergeSorted } from './injectables'

/** A null value is a tombstone. It suppresses any older entry for the same key. */
export type RunEntry = readonly [key: number, value: number | null]

export interface SortedRun {
  readonly entries: readonly RunEntry[]
  readonly lookup: (key: number) => number | null | undefined
  readonly filterBytes: number
  readonly bytes: number
}

/** Record accounting for a uint32 key, one tag byte, and a uint32 value on writes. */
export function recordBytes(value: RunEntry[1]): number {
  return value === null ? 5 : 9
}

/** The source yields unique keys in ascending order. Tuples are shared as read-only values. */
export function sortedRun(source: Iterable<RunEntry>): SortedRun {
  const entries = Array.from(source)

  return {
    entries,
    bytes: entries.reduce((total, [, value]) => total + recordBytes(value), 0),
    filterBytes: 0,
    lookup(key) {
      const entry = entries[seek(entries, key)]

      return entry?.[0] === key ? entry[1] : undefined
    },
  }
}

function seek(entries: readonly RunEntry[], key: number): number {
  let left = 0
  let right = entries.length

  while (left < right) {
    const middle = Math.floor((left + right) / 2)

    if (entries[middle][0] < key) {
      left = middle + 1
    } else {
      right = middle
    }
  }

  return left
}

export function* entriesInRun(run: SortedRun, start: number, end: number): Generator<RunEntry> {
  for (let index = seek(run.entries, start); index < run.entries.length && run.entries[index][0] < end; index++) {
    yield run.entries[index]
  }
}

/** Earlier sources win on key equality, including tombstones. */
export function* mergeEntries(sources: readonly Iterable<RunEntry>[]): Generator<RunEntry> {
  let previous: number | undefined

  for (const entry of mergeSorted((left, right) => left[0] - right[0], sources)) {
    if (entry[0] !== previous) {
      yield entry
      previous = entry[0]
    }
  }
}
