import type { MinimizerIndex, MinimizerIndexFactory, ReadClusteringLayout } from '../../src/index'

/** One index call made by a clustering run: an added representative's keys, or a read's looked-up keys. */
export type IndexCall = readonly ['add' | 'lookup', readonly number[]]

/**
 * Record every index call a clustering run makes, so a benchmark can replay the same calls against each layout with
 * the scan, scoring, and mapping removed.
 */
export function recordIndexCalls(layout: ReadClusteringLayout): {
  readonly layout: ReadClusteringLayout
  readonly calls: IndexCall[]
} {
  const calls: IndexCall[] = []
  const createIndex: MinimizerIndexFactory = () => {
    const inner = layout.createIndex()
    let lookup: number[] = []
    const flush = (): void => {
      if (lookup.length > 0) {
        calls.push(['lookup', lookup])
        lookup = []
      }
    }
    const traced: MinimizerIndex = {
      kind: inner.kind,
      get size() {
        return inner.size
      },
      get representativeCount() {
        return inner.representativeCount
      },
      get postingCount() {
        return inner.postingCount
      },
      add: (keys) => {
        flush()
        calls.push(['add', keys.slice()])
        return inner.add(keys)
      },
      forEachPosting: (key, visit) => {
        lookup.push(key)
        inner.forEachPosting(key, visit)
      },
    }
    return traced
  }
  return { layout: { ...layout, createIndex }, calls }
}

/** Replay recorded calls into a fresh index and return a checksum of every visited posting. */
export function replayIndexCalls(create: MinimizerIndexFactory, calls: readonly IndexCall[]): number {
  const index = create()
  let checksum = 0
  const visit = (representative: number): void => {
    checksum += representative
  }
  for (const [operation, keys] of calls) {
    if (operation === 'add') {
      checksum += index.add(keys)
    } else {
      for (const key of keys) {
        index.forEachPosting(key, visit)
      }
    }
  }
  return checksum
}

/** How many minimizers hold one, two, and more representatives, from the keys each representative was added with. */
export function postingLengths(calls: readonly IndexCall[]): { keys: number; single: number; double: number } {
  const lengths = new Map<number, number>()
  for (const [operation, keys] of calls) {
    if (operation === 'add') {
      for (const key of new Set(keys)) {
        lengths.set(key, (lengths.get(key) ?? 0) + 1)
      }
    }
  }
  let single = 0
  let double = 0
  for (const length of lengths.values()) {
    single += length === 1 ? 1 : 0
    double += length === 2 ? 1 : 0
  }
  return { keys: lengths.size, single, double }
}
