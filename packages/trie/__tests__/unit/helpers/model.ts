import type { SegmentedTrieEntry } from 'src'

/**
 * Naive reference implementation of the segmented-trie contract, used as an
 * oracle for the property tests.
 *
 * Every entry sits in one `Map` keyed by the JSON form of its segment array,
 * which is injective because segments are strings. `longestPrefix` scans every
 * key and keeps the longest one that prefixes the query. That costs O(n * m)
 * per lookup, which is exactly the cost the trie exists to avoid, but it is
 * obviously correct by inspection, which is the only property an oracle needs.
 *
 * Iteration order follows the `Map`: first insertion wins on overwrite, and a
 * deleted-then-reinserted key moves to the end. The real trie preserves the
 * same order except when a deleted key is the prefix of a longer live key, so
 * order-insensitive comparisons use {@link sameKeySet}.
 */
export interface ReferenceTrie<V> {
  /** Number of stored keys. */
  readonly size: number
  /** Return `true` when the exact key is stored. */
  has(segments: readonly string[]): boolean
  /** Return the value stored under the exact key, or `undefined`. */
  get(segments: readonly string[]): V | undefined
  /** Store `value` under the key, overwriting in place. */
  set(segments: readonly string[], value: V): void
  /**
   * Remove the key.
   *
   * @returns `true` when a stored key was removed.
   */
  delete(segments: readonly string[]): boolean
  /** The longest stored key that prefixes the query, with its value, or `undefined`. */
  longestPrefix(segments: readonly string[]): SegmentedTrieEntry<V> | undefined
  /** Every stored key, in the `Map` order described above. */
  keys(): (readonly string[])[]
}

/** Canonical comparison form of one key: the JSON encoding of a string array is injective. */
function canonicalKey(segments: readonly string[]): string {
  return JSON.stringify(segments)
}

/** Create a {@link ReferenceTrie}, optionally pre-populated. */
export function referenceTrie<V>(entries?: Iterable<SegmentedTrieEntry<V>>): ReferenceTrie<V> {
  const entryByCanonicalKey = new Map<string, SegmentedTrieEntry<V>>()

  const set = (segments: readonly string[], value: V): void => {
    // A copy per set, so later mutation of the caller's array cannot disturb
    // the stored key. The real trie makes the same guarantee.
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

      // A copy per call, matching the real trie's fresh return values.
      return best === undefined ? undefined : { segments: [...best.segments], value: best.value }
    },

    keys(): (readonly string[])[] {
      return [...entryByCanonicalKey.values()].map((entry) => entry.segments)
    },
  }
}

/** Return `true` when `prefix` is exactly the first `prefix.length` segments of `segments`. */
export function isSegmentPrefix(prefix: readonly string[], segments: readonly string[]): boolean {
  if (prefix.length > segments.length) {
    return false
  }

  return prefix.every((segment, index) => segment === segments[index])
}

/**
 * Compare two key collections order-insensitively, by the canonical form of
 * each key. Two tries built by different operation histories can legitimately
 * disagree on iteration order while holding the same keys.
 */
export function sameKeySet(left: Iterable<readonly string[]>, right: Iterable<readonly string[]>): boolean {
  return (
    JSON.stringify(Array.from(left, canonicalKey).toSorted()) ===
    JSON.stringify(Array.from(right, canonicalKey).toSorted())
  )
}

/** Structural equality of two optional entries: both absent, or same key and value. */
export function sameEntry<V>(
  left: SegmentedTrieEntry<V> | undefined,
  right: SegmentedTrieEntry<V> | undefined,
): boolean {
  if (left === undefined || right === undefined) {
    return left === right
  }

  return JSON.stringify(left.segments) === JSON.stringify(right.segments) && left.value === right.value
}
