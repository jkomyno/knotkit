import type { Order } from 'knotkit/heap'

/**
 * The index layouts this package constructs, in recommended-default order. `augmented-red-black-tree` keeps every
 * update logarithmic; `sorted-array` keeps entries contiguous for a set that is built once and queried many times.
 */
export const INTERVAL_INDEX_KINDS: readonly ['augmented-red-black-tree', 'sorted-array'] = Object.freeze([
  'augmented-red-black-tree',
  'sorted-array',
] as const)

/** A layout of {@link IntervalIndex}, the serializable discriminant its `kind` reports. */
export type IntervalIndexKind = (typeof INTERVAL_INDEX_KINDS)[number]

/**
 * One stored closed interval `[start, end]` and its value. `id` is the number `add` returned for it. An entry is
 * frozen: the index hands out the object it stores, so a caller cannot move an interval without `delete` and `add`.
 */
export interface IntervalEntry<K, V> {
  readonly id: number
  readonly start: K
  readonly end: K
  readonly value: V
}

/** One interval for a factory's initial entries, in the same argument order as `add`. */
export type IntervalInput<K, V> = readonly [start: K, end: K, value: V]

/**
 * A mutable set of closed intervals `[start, end]` over an injected `Order<K>`, answering which intervals hold a point
 * or overlap a range.
 *
 * Entries are identified by the `id` that `add` returns, so identical intervals coexist. Every walk yields entries in
 * ascending `(start, id)` order. Keep the order a stable total order, keep stored keys unchanged, and keep the order
 * free of writes to the index.
 */
export interface IntervalIndex<K, V> {
  readonly kind: IntervalIndexKind
  /** Number of stored entries. */
  readonly size: number
  /**
   * Store the closed interval `[start, end]` and return its id: a nonnegative integer, larger than every id this index
   * returned before, never reused, including after `clear`. Initial entries take ids `0, 1, …` in input order.
   *
   * @throws {IntervalIndexInvalidInputError} With `INVALID_INTERVAL` when `start` sorts after `end`.
   */
  readonly add: (start: K, end: K, value: V) => number
  /** Remove the entry with `id` and report whether it existed. */
  readonly delete: (id: number) => boolean
  /** Whether an entry with `id` is stored. O(1). */
  readonly has: (id: number) => boolean
  /** The stored entry with `id`, or `undefined`. O(1). */
  readonly get: (id: number) => IntervalEntry<K, V> | undefined
  /**
   * Walk every entry whose interval holds `point`: `start <= point <= end` under the order.
   *
   * @throws {IntervalIndexInvalidInputError} With `MODIFIED_DURING_ITERATION` on advancement after an `add`, a
   * successful `delete`, or a `clear` of a nonempty index.
   */
  readonly atPoint: (point: K) => IterableIterator<IntervalEntry<K, V>>
  /**
   * Walk every entry whose interval shares at least one point with the closed range `[start, end]`:
   * `entry.start <= end` and `start <= entry.end`. Touching endpoints overlap. The range is checked when the call is
   * made, not on the first step.
   *
   * @throws {IntervalIndexInvalidInputError} With `INVALID_INTERVAL` when `start` sorts after `end`, or
   * `MODIFIED_DURING_ITERATION` on advancement after an `add`, a successful `delete`, or a `clear` of a nonempty index.
   */
  readonly overlapping: (start: K, end: K) => IterableIterator<IntervalEntry<K, V>>
  /**
   * Walk every entry in ascending `(start, id)` order.
   *
   * @throws {IntervalIndexInvalidInputError} With `MODIFIED_DURING_ITERATION` on advancement after an `add`, a
   * successful `delete`, or a `clear` of a nonempty index.
   */
  readonly entries: () => IterableIterator<IntervalEntry<K, V>>
  /**
   * The same function as `entries`.
   *
   * @throws {IntervalIndexInvalidInputError} With `MODIFIED_DURING_ITERATION` on advancement after an `add`, a
   * successful `delete`, or a `clear` of a nonempty index.
   */
  readonly [Symbol.iterator]: () => IterableIterator<IntervalEntry<K, V>>
  /** Remove every entry. Ids keep counting up from where they were. */
  readonly clear: () => void
}

/**
 * A factory that builds an {@link IntervalIndex} over `order`, optionally seeded with initial entries.
 *
 * @throws {IntervalIndexInvalidInputError} With `INVALID_INTERVAL` when an initial entry's start sorts after its end.
 */
export type IntervalIndexFactory = <K, V>(
  order: Order<K>,
  initialEntries?: Iterable<IntervalInput<K, V>>,
) => IntervalIndex<K, V>
