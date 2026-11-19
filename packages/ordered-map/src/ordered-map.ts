export const ORDERED_MAP_KINDS: readonly ['indexed-skip-list'] = Object.freeze(['indexed-skip-list'])
export type OrderedMapKind = (typeof ORDERED_MAP_KINDS)[number]

/** Key equivalence is comparator equality. Reads and writes take expected O(log n) time under independent uniform draws. */
export interface OrderedMap<K, V> {
  readonly kind: OrderedMapKind
  readonly size: number
  /** Preserve the original key on replacement. Only a new key consumes a random draw.
   * @throws {OrderedMapInvalidInputError} With INVALID_SOURCE_VALUE for a draw outside [0, 1).
   */
  readonly set: (key: K, value: V) => void
  /** Read a value, or undefined when absent. Use has to distinguish a stored undefined. */
  readonly get: (key: K) => V | undefined
  readonly has: (key: K) => boolean
  /** Remove an equivalent key and report whether it existed. */
  readonly delete: (key: K) => boolean
  /** Count keys at or below the given key in comparator order. */
  readonly rank: (key: K) => number
  /** Read the entry at a zero-based position. Negative positions count from the end.
   * @throws {OrderedMapInvalidInputError} With INVALID_INDEX for a noninteger or out-of-range position.
   */
  readonly at: (position: number) => readonly [K, V]
  /** Walk all entries or the half-open range [start, end) in comparator order.
   * Expected O(log n + k) for k range results, O(n) for a full walk.
   * @throws {OrderedMapInvalidInputError} With MODIFIED_DURING_ITERATION on advancement after a set or successful deletion.
   */
  readonly entries: (...bounds: [] | [start: K, end: K]) => IterableIterator<readonly [K, V]>
  /** The same full walk as entries().
   * @throws {OrderedMapInvalidInputError} With MODIFIED_DURING_ITERATION on advancement after a set or successful deletion.
   */
  readonly [Symbol.iterator]: () => IterableIterator<readonly [K, V]>
}
