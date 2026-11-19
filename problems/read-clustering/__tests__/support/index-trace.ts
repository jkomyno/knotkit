import type { MinimizerIndex, MinimizerIndexFactory } from '../../src/index'

/** One index call made by a clustering run: an added representative's keys, or the keys one read looked up. */
export type IndexCall = readonly ['add' | 'forEachPosting', readonly number[]]

/**
 * Record every index call a clustering run makes, so a benchmark can replay the same calls against each layout with
 * the scan, scoring, and mapping removed.
 */
export function recordIndexCalls(create: MinimizerIndexFactory): {
  readonly createIndex: MinimizerIndexFactory
  readonly calls: IndexCall[]
} {
  const calls: IndexCall[] = []
  const createIndex: MinimizerIndexFactory = () => {
    const inner = create()
    let queried: number[] = []
    const flush = (): void => {
      if (queried.length > 0) {
        calls.push(['forEachPosting', queried])
        queried = []
      }
    }
    const traced: MinimizerIndex = {
      kind: inner.kind,
      get size() {
        return inner.size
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
        queried.push(key)
        inner.forEachPosting(key, visit)
      },
    }
    return traced
  }
  return { createIndex, calls }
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

/** How many minimizer keys hold exactly one and exactly two representatives, from the recorded `add` calls. */
export function postingLengths(calls: readonly IndexCall[]): {
  readonly minimizers: number
  readonly withOnePosting: number
  readonly withTwoPostings: number
} {
  const lengths = new Map<number, number>()
  for (const [operation, keys] of calls) {
    if (operation === 'add') {
      for (const key of new Set(keys)) {
        lengths.set(key, (lengths.get(key) ?? 0) + 1)
      }
    }
  }
  let withOnePosting = 0
  let withTwoPostings = 0
  for (const length of lengths.values()) {
    withOnePosting += length === 1 ? 1 : 0
    withTwoPostings += length === 2 ? 1 : 0
  }
  return { minimizers: lengths.size, withOnePosting, withTwoPostings }
}
