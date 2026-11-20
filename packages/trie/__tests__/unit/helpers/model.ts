import type { SegmentedTrieEntry } from '../../../src'

/**
 * Iteration order follows the `Map`; the real trie preserves it except when a deleted key
 * is the prefix of a longer live key, so order-insensitive comparisons use {@link sameKeySet}.
 */
export interface ReferenceTrie<V> {
  readonly size: number
  has(segments: readonly string[]): boolean
  get(segments: readonly string[]): V | undefined
  set(segments: readonly string[], value: V): void
  delete(segments: readonly string[]): boolean
  longestPrefix(segments: readonly string[]): SegmentedTrieEntry<V> | undefined
  keys(): (readonly string[])[]
}

function canonicalKey(segments: readonly string[]): string {
  return JSON.stringify(segments)
}

export function referenceTrie<V>(entries?: Iterable<SegmentedTrieEntry<V>>): ReferenceTrie<V> {
  const entryByCanonicalKey = new Map<string, SegmentedTrieEntry<V>>()

  const set = (segments: readonly string[], value: V): void => {
    entryByCanonicalKey.set(canonicalKey(segments), { segments: [...segments], value })
  }

  if (entries !== undefined) {
    for (const entry of entries) {
      set(entry.segments, entry.value)
    }
  }

  return {
    get size(): number {
      return entryByCanonicalKey.size
    },

    has(segments: readonly string[]): boolean {
      return entryByCanonicalKey.has(canonicalKey(segments))
    },

    get(segments: readonly string[]): V | undefined {
      return entryByCanonicalKey.get(canonicalKey(segments))?.value
    },

    set,

    delete(segments: readonly string[]): boolean {
      return entryByCanonicalKey.delete(canonicalKey(segments))
    },

    longestPrefix(segments: readonly string[]): SegmentedTrieEntry<V> | undefined {
      let best: SegmentedTrieEntry<V> | undefined

      for (const entry of entryByCanonicalKey.values()) {
        if (
          isSegmentPrefix(entry.segments, segments) &&
          (best === undefined || entry.segments.length > best.segments.length)
        ) {
          best = entry
        }
      }

      return best === undefined ? undefined : { segments: [...best.segments], value: best.value }
    },

    keys(): (readonly string[])[] {
      return [...entryByCanonicalKey.values()].map((entry) => entry.segments)
    },
  }
}

export function isSegmentPrefix(prefix: readonly string[], segments: readonly string[]): boolean {
  if (prefix.length > segments.length) {
    return false
  }

  return prefix.every((segment, index) => segment === segments[index])
}

export function sameKeySet(left: Iterable<readonly string[]>, right: Iterable<readonly string[]>): boolean {
  return (
    JSON.stringify(Array.from(left, canonicalKey).toSorted()) ===
    JSON.stringify(Array.from(right, canonicalKey).toSorted())
  )
}

export function sameEntry<V>(
  left: SegmentedTrieEntry<V> | undefined,
  right: SegmentedTrieEntry<V> | undefined,
): boolean {
  if (left === undefined || right === undefined) {
    return left === right
  }

  return JSON.stringify(left.segments) === JSON.stringify(right.segments) && left.value === right.value
}
