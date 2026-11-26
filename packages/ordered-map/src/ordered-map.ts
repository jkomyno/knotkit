import type { Order } from 'knotkit/heap'

/** Every ordered map layout, with the recommended default first. */
export const ORDERED_MAP_KINDS: readonly ['b-tree', 'indexed-skip-list'] = Object.freeze([
  'b-tree',
  'indexed-skip-list',
] as const)
export type OrderedMapKind = (typeof ORDERED_MAP_KINDS)[number]

/** The constructor shape every layout shares: an empty map ordered by `order`. */
export type OrderedMapFactory = <K, V>(order: Order<K>) => OrderedMap<K, V>

/** Optional walk bounds: none for every entry, `[start]` for `[start, +∞)`, `[start, end]` for `[start, end)`. */
export type OrderedMapBounds<K> = [] | [start: K] | [start: K, end: K]

/** Key equivalence is comparator equality. Each layout documents its own time bounds. */
export interface OrderedMap<K, V> {
  readonly kind: OrderedMapKind
  readonly size: number
  /** Insert or replace a value. Replacement preserves the original stored key.
   * @throws {OrderedMapInvalidInputError} With INVALID_SOURCE_VALUE when a randomized layout draws outside [0, 1).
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
  /** Read the entry with the smallest stored key at or above `key`, or undefined when every stored key is below it. */
  readonly ceiling: (key: K) => readonly [K, V] | undefined
  /** Read the entry with the largest stored key at or below `key`, or undefined when every stored key is above it. */
  readonly floor: (key: K) => readonly [K, V] | undefined
  /** Walk every entry, `[start, +∞)`, or the half-open range `[start, end)` in ascending comparator order.
   * Equal or reversed bounds yield nothing.
   * @throws {OrderedMapInvalidInputError} With MODIFIED_DURING_ITERATION on advancement after a set or successful deletion.
   */
  readonly entries: (...bounds: OrderedMapBounds<K>) => IterableIterator<readonly [K, V]>
  /** Walk exactly the entries `entries(...bounds)` walks, in descending comparator order.
   * @throws {OrderedMapInvalidInputError} With MODIFIED_DURING_ITERATION on advancement after a set or successful deletion.
   */
  readonly entriesReverse: (...bounds: OrderedMapBounds<K>) => IterableIterator<readonly [K, V]>
  /** The same full walk as entries().
   * @throws {OrderedMapInvalidInputError} With MODIFIED_DURING_ITERATION on advancement after a set or successful deletion.
   */
  readonly [Symbol.iterator]: () => IterableIterator<readonly [K, V]>
}
