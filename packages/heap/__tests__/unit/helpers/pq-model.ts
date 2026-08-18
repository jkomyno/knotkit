import type { Order } from 'src'

/** One keyed occupant of the reference priority queue. */
export interface ReferenceEntry<K, V> {
  /** The ordering key, exactly as last pushed or updated. */
  readonly key: K
  /** The identity of the entry, unique across the queue by SameValueZero. */
  readonly value: V
}

/**
 * Naive reference model of the indexed priority-queue contract, used as an
 * oracle for the property tests.
 *
 * Backed by a `Map<V, K>` — the same SameValueZero value identity the real
 * structures use (R13) — every order question is answered by copying the
 * live entries and sorting them under the *effective* key order (the base
 * order for min kinds, `reverseOrder(base)` for max kinds). That costs
 * O(n log n) per question, which is exactly the cost the indexed overlay
 * exists to avoid, but it is obviously correct by inspection, which is the
 * only property an oracle needs.
 *
 * Duplicate keys make extraction a *tie between different values*, and tie
 * order is contractually unspecified (R13, R15): a real structure may pop
 * any of the tied entries. The model therefore never chooses its own tie
 * break for a partial extraction — commands mirror the value the real
 * structure actually extracted through {@link ReferencePriorityQueue.removeExact},
 * which keeps per-value questions (`has`, `keyOf`, duplicate rejection)
 * answerable by exact comparison. The model's sorted copy still decides
 * *which keys* are extreme, so order assertions compare keys by
 * order-equality, never values.
 *
 * Invalid requests throw plain `Error`, mirroring the real structures'
 * coded throws; the command layer's `check` preconditions keep the model on
 * the valid path, and the real structures' error codes are asserted directly.
 */
export interface ReferencePriorityQueue<K, V> {
  /** Number of entries currently held. */
  readonly size: number
  /** Return `true` when no entries are held. */
  isEmpty(): boolean
  /** Return `true` when `value` is resident. SameValueZero, O(1). */
  has(value: V): boolean
  /**
   * Return the extreme entry under the effective order, without removing it.
   * Under tied keys the returned value is the model's insertion-order
   * tiebreak; assert only its key.
   *
   * @throws {Error} When the model is empty.
   */
  peekEntry(): ReferenceEntry<K, V>
  /**
   * Remove exactly `value` and return its stored entry. This is how
   * commands mirror a real extraction: the value comes from the real
   * structure, and the model validates it was genuinely resident while
   * staying in per-value lockstep.
   *
   * @throws {Error} When `value` is not resident.
   */
  removeExact(value: V): ReferenceEntry<K, V>
  /**
   * Insert a new entry.
   *
   * @throws {Error} When `value` is already resident.
   */
  push(key: K, value: V): void
  /**
   * Replace the key of a resident value.
   *
   * @throws {Error} When `value` is not resident.
   */
  updateKey(key: K, value: V): void
  /**
   * Return the key currently stored for `value`.
   *
   * @throws {Error} When `value` is not resident.
   */
  keyOf(value: V): K
  /** Remove every entry, returning them sorted under the effective order. */
  drain(): ReferenceEntry<K, V>[]
}

/** Create a {@link ReferencePriorityQueue} ordered by the structure's effective key order. */
export function referencePriorityQueue<K, V>(order: Order<K>): ReferencePriorityQueue<K, V> {
  const entryByValue = new Map<V, K>()

  /** Live entries sorted under the effective order; insertion order breaks ties. */
  const sortedEntries = (): ReferenceEntry<K, V>[] =>
    [...entryByValue].map(([value, key]) => ({ key, value })).toSorted((self, that) => order(self.key, that.key))

  const residentEntryOf = (value: V): ReferenceEntry<K, V> => {
    const key = entryByValue.get(value)

    if (key === undefined) {
      throw new Error('Reference priority queue does not hold the value')
    }

    return { key, value }
  }

  return {
    get size(): number {
      return entryByValue.size
    },

    isEmpty(): boolean {
      return entryByValue.size === 0
    },

    has(value: V): boolean {
      return entryByValue.has(value)
    },

    peekEntry(): ReferenceEntry<K, V> {
      const sorted = sortedEntries()

      if (sorted.length === 0) {
        throw new Error('Reference priority queue is empty')
      }

      return sorted[0]
    },

    removeExact(value: V): ReferenceEntry<K, V> {
      const entry = residentEntryOf(value)

      entryByValue.delete(value)

      return entry
    },

    push(key: K, value: V): void {
      if (entryByValue.has(value)) {
        throw new Error('Reference priority queue already holds the value')
      }

      // Insertion order is the map's iteration order; a `set` of an existing
      // key preserves position, but `push` never reaches one.
      entryByValue.set(value, key)
    },

    updateKey(key: K, value: V): void {
      residentEntryOf(value)
      // SameValueZero refresh: position preserved, key replaced — the whole
      // of the contract's comparator-equal fast path.
      entryByValue.set(value, key)
    },

    keyOf(value: V): K {
      return residentEntryOf(value).key
    },

    drain(): ReferenceEntry<K, V>[] {
      const drained = sortedEntries()

      entryByValue.clear()

      return drained
    },
  }
}

/** Canonical sorted-string form of a `[key, value]`-pair sequence. */
const canonicalPairs = <K, V>(pairs: readonly (readonly [K, V])[]): string =>
  JSON.stringify(pairs.map(([key, value]) => JSON.stringify([key, value])).toSorted())

/**
 * Reduce two `[key, value]`-pair sequences to their canonical sorted-string
 * forms and compare, so two sequences holding the same pair multiset compare
 * equal regardless of the order each happened to extract comparator-equal
 * keys in.
 *
 * Valid only between states that are per-value identical — a full drain
 * against a model kept in `removeExact` lockstep, never two structures that
 * each broke their own ties during partial extraction.
 *
 * Pairs are canonicalized through `JSON.stringify` of `[key, value]`. The
 * property suites generate number keys and string values, where that form is
 * exact; object identities or non-JSON-safe elements would need a different
 * canonical form and are not generated here.
 */
export function samePairMultiset<K, V>(
  left: readonly (readonly [K, V])[],
  right: readonly (readonly [K, V])[],
): boolean {
  return canonicalPairs(left) === canonicalPairs(right)
}
