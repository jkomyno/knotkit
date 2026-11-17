/**
 * The options every bitset factory accepts, whatever its container layout.
 *
 * The record is the same for both layouts, so a caller can switch layout by
 * changing the factory alone.
 */
export interface BitsetOptions {
  /**
   * Ids to add in iteration order as the bitset is built, as if by `add`.
   *
   * A `Bitset` from this package is copied container by container instead of id
   * by id, which also makes it the way to take an untouched copy of another
   * bitset.
   */
  readonly items?: Iterable<number>
}

/**
 * A growable set of unsigned 32-bit ids, and an ES set-like: it exposes `size`,
 * a total `has`, and `keys`, so `Set.prototype.union`, `intersection`,
 * `isSubsetOf`, `isDisjointFrom`, and `new Set(bitset)` accept it directly.
 *
 * Because the id domain is closed, the structure can answer what a hash set
 * cannot: `rank` and `ceiling` are order statistics, `at` reads by position in
 * ascending order, and every bulk operation works a machine word at a time.
 *
 * Every member is declared in property syntax so `strictFunctionTypes` keeps
 * parameters contravariant, as in `@knotkit/deque`.
 */
export interface Bitset {
  /** The container layout this bitset uses: `'roaring'` or `'dense'`. */
  readonly kind: BitsetKind
  /** Number of stored ids. `O(1)`. The bitset is empty when this is `0`. */
  readonly size: number
  /**
   * Whether `id` is stored. Total: returns `false` for any value that is not an
   * id (`-1`, `1.5`, `NaN`, a string, `2 ** 32`), as `Set.prototype.has` does
   * for a value it does not hold. `O(1)` for `dense`; `O(log c + log n)` for a
   * `roaring` array container and `O(log c)` for a bitmap container, where `c`
   * is the number of occupied chunks and `n` a container's cardinality.
   */
  readonly has: (id: number) => boolean
  /**
   * Add `id`. `O(1)` amortized for `dense`; `O(log c + n)` for a `roaring` array
   * container, which shifts its tail.
   *
   * @returns Whether the id was absent.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when `id` is not in `0 … BITSET_MAX_ID`.
   */
  readonly add: (id: number) => boolean
  /**
   * Remove `id`, as {@link add} costs.
   *
   * @returns Whether the id was present.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when `id` is not in `0 … BITSET_MAX_ID`.
   */
  readonly delete: (id: number) => boolean
  /**
   * Add every id in `[start, end)`. `O((end - start) / 32)` for `dense`; `O(chunks in span)` for `roaring`.
   *
   * @returns The number of ids whose membership changed.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when an argument is
   * not in `0 … 2 ** 32`, or `INVALID_RANGE` when `start > end`.
   */
  readonly addRange: (start: number, end: number) => number
  /**
   * Remove every id in `[start, end)`, as {@link addRange} costs.
   *
   * @returns The number of ids whose membership changed.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when an argument is
   * not in `0 … 2 ** 32`, or `INVALID_RANGE` when `start > end`.
   */
  readonly deleteRange: (start: number, end: number) => number
  /** Remove every id and release the storage that held them. `O(1)`. */
  readonly clear: () => void
  /**
   * Add every id of `ids`.
   *
   * The operand is read completely and validated before anything is added, so
   * the call applies completely or not at all. An operand that is this
   * package's own `Bitset` is copied container by container, which makes
   * `set.addAll(set)` a no-op.
   *
   * @returns The number of ids whose membership changed.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when the operand yields a value outside `0 … BITSET_MAX_ID`.
   */
  readonly addAll: (ids: Iterable<number>) => number
  /**
   * Remove every id of `ids`.
   *
   * @returns The number of ids whose membership changed.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when the operand yields a value outside `0 … BITSET_MAX_ID`.
   */
  readonly deleteAll: (ids: Iterable<number>) => number
  /**
   * Keep only the ids `ids` contains. The operand is read completely first, so
   * the call applies completely or not at all.
   *
   * @returns The number of ids whose membership changed.
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when the operand yields a value outside `0 … BITSET_MAX_ID`.
   */
  readonly retainAll: (ids: Iterable<number>) => number
  /** Whether both bitsets hold exactly the same ids. Compares cardinality first, then container by container. */
  readonly equals: (other: Bitset) => boolean
  /** Whether every id of this bitset is in `other`. */
  readonly isSubsetOf: (other: Bitset) => boolean
  /** Whether the two bitsets share no id. Stops at the first shared chunk. */
  readonly isDisjointFrom: (other: Bitset) => boolean
  /** The number of ids both bitsets hold, without allocating a third bitset. */
  readonly intersectionSize: (other: Bitset) => number
  /**
   * Return the id at `position`: the `position`-th smallest for
   * `0 <= position < size`, and the `-position`-th largest for
   * `-size <= position < 0`, so `at(0)` is the smallest id and `at(-1)` the largest.
   *
   * @throws {BitsetInvalidInputError} With code `INVALID_INDEX` when `position`
   * is not an integer or falls outside `-size … size - 1`.
   */
  readonly at: (position: number) => number
  /**
   * Return the number of stored ids at or below `id`, matching Roaring's
   * convention: `rank(BITSET_MAX_ID) === size`, and `at(rank(id) - 1) === id`
   * for every stored id.
   *
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when `id` is not in `0 … BITSET_MAX_ID`.
   */
  readonly rank: (id: number) => number
  /**
   * Return the smallest stored id at or above `bound`, or `undefined` when none
   * exists. Accepts the whole bound domain, so `ceiling(2 ** 32)` is always
   * `undefined` and the scan idiom `ceiling(id + 1)` never throws.
   *
   * @throws {BitsetInvalidInputError} With code `INVALID_ID` when `bound` is not in `0 … 2 ** 32`.
   */
  readonly ceiling: (bound: number) => number | undefined
  /**
   * Iterate over every stored id in ascending order, lazily, allocating only the
   * iterator's own result object per step.
   *
   * @throws {BitsetInvalidInputError} With code `MODIFIED_DURING_ITERATION` from
   * a step taken after the bitset changed since this call returned. An iterator
   * that has finished stays finished.
   */
  readonly values: () => IterableIterator<number>
  /** The same function as {@link values}, so a bitset satisfies the ES set-like contract. */
  readonly keys: () => IterableIterator<number>
  /** The same function as {@link values}, so `for (const id of bitset)` works. */
  readonly [Symbol.iterator]: () => IterableIterator<number>
}

/**
 * Every container layout this package provides, as a runtime value.
 *
 * `roaring` is first because it is the recommended default: an agent that has
 * not stated its id range should land on the layout whose memory follows its
 * content. The default is stated here and in the capability record, never as an
 * unqualified factory alias.
 */
export const BITSET_KINDS: readonly ['roaring', 'dense'] = Object.freeze(['roaring', 'dense'])

/** Container layouts of the bitset factories. */
export type BitsetKind = (typeof BITSET_KINDS)[number]

/** The signature every layout fits, so one `BITSET_LAYOUTS` table is sweepable. */
export interface BitsetFactory {
  (options?: BitsetOptions): Bitset
}

/** The largest storable id: `2 ** 32 - 1`, roaring's own domain ceiling. */
export const BITSET_MAX_ID: number = 4_294_967_295

/**
 * The exclusive top of the id domain: `2 ** 32`.
 *
 * It is a legal *bound* and never a legal id, which is what lets a range write
 * name the whole domain and lets `ceiling` say "past the end" without a sentinel.
 */
export const BITSET_MAX_BOUND: number = 4_294_967_296
