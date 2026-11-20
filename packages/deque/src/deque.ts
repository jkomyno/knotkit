/**
 * The options every deque factory accepts, whatever its storage.
 *
 * The record is the same for every layout, so a caller can switch layout by
 * changing the factory alone.
 */
export interface DequeOptions<A> {
  /**
   * Elements to push at the back, in iteration order, as the deque is built.
   * With {@link capacity}, only the last `capacity` of them remain, as if each
   * had been pushed in turn.
   */
  readonly items?: Iterable<A>
  /**
   * The most elements the deque holds. A push onto a full deque evicts the
   * element at the opposite end and returns it, which makes a bounded deque a
   * sliding window. Must be `Infinity` or a positive safe integer no larger
   * than {@link DEQUE_MAX_CAPACITY}. Omit it, or pass `Infinity`, for a deque
   * that grows without bound; that is the value {@link Deque.capacity} reports.
   */
  readonly capacity?: number
}

/**
 * A double-ended queue over a ring buffer: O(1) amortized pushes and O(1)
 * pops, peeks, and index reads at both ends.
 *
 * The front is where iteration starts. `undefined` is not a storable value,
 * so a push returning `undefined` always means nothing was evicted.
 *
 * The type parameter is invariant: a mutable deque both consumes and produces
 * `A`. Every callable member is declared in property syntax so
 * `strictFunctionTypes` keeps the parameters contravariant; method-syntax
 * parameters would compare bivariantly and let `Deque<Dog>` widen into
 * `Deque<Animal>`, defeating the invariance `in out` exists to enforce.
 */
export interface Deque<in out A> {
  /** The storage this deque uses: `'array'` or `'float64-array'`. */
  readonly kind: DequeKind
  /** Number of elements held. O(1). The deque is empty when this is `0`. */
  readonly size: number
  /** The most elements the deque holds before a push evicts; `Infinity` when it grows without bound. */
  readonly capacity: number
  /**
   * Add an element at the back. O(1) amortized.
   *
   * @returns The element evicted from the front when the deque was at
   * capacity; otherwise `undefined`.
   * @throws {DequeInvalidInputError} With code `INVALID_VALUE` when the layout
   * cannot store the value, or `MAX_CAPACITY_EXCEEDED` when growing would pass
   * {@link DEQUE_MAX_CAPACITY} or the runtime refuses the allocation. The
   * deque is unchanged after either.
   */
  readonly pushBack: (value: A) => A | undefined
  /**
   * Add an element at the front. O(1) amortized.
   *
   * @returns The element evicted from the back when the deque was at capacity;
   * otherwise `undefined`.
   * @throws {DequeInvalidInputError} With code `INVALID_VALUE` or
   * `MAX_CAPACITY_EXCEEDED`, as {@link pushBack} does.
   */
  readonly pushFront: (value: A) => A | undefined
  /**
   * Remove and return the element at the back. O(1).
   *
   * @throws {DequeInvalidInputError} With code `EMPTY` when the deque is empty.
   */
  readonly popBack: () => A
  /**
   * Remove and return the element at the front. O(1).
   *
   * @throws {DequeInvalidInputError} With code `EMPTY` when the deque is empty.
   */
  readonly popFront: () => A
  /**
   * Return the element at the back without removing it. O(1).
   *
   * @throws {DequeInvalidInputError} With code `EMPTY` when the deque is empty.
   */
  readonly peekBack: () => A
  /**
   * Return the element at the front without removing it. O(1).
   *
   * @throws {DequeInvalidInputError} With code `EMPTY` when the deque is empty.
   */
  readonly peekFront: () => A
  /**
   * Return the element at `index`, counted from the front for
   * `0 <= index < size` and from the back for `-size <= index < 0`. O(1).
   *
   * @throws {DequeInvalidInputError} With code `INVALID_INDEX` when `index` is
   * not an integer or falls outside that range.
   */
  readonly at: (index: number) => A
  /** Remove every element and release the storage that held them. O(1). Keeps {@link capacity}. */
  readonly clear: () => void
  /**
   * Iterate over every element from front to back, lazily. O(1) per step.
   *
   * @throws {DequeInvalidInputError} With code `MODIFIED_DURING_ITERATION`
   * from a step taken after the deque was pushed to, popped from, or cleared
   * since this call returned. An iterator that has finished stays finished.
   */
  readonly values: () => IterableIterator<A>
  /** The same function as {@link values}, so `for (const value of deque)` works. */
  readonly [Symbol.iterator]: () => IterableIterator<A>
}

/**
 * Every storage layout this package provides, as a runtime value.
 *
 * Exported so a caller can enumerate the layouts exhaustively without
 * restating them, and so {@link DequeKind} is derived from the list rather
 * than duplicating it. `__DEQUE_LAYOUTS` in `layouts.ts` is the matching
 * construction table.
 */
export const DEQUE_KINDS: readonly ['array', 'float64-array'] = Object.freeze(['array', 'float64-array'])

/** Storage layouts of the deque factories. */
export type DequeKind = (typeof DEQUE_KINDS)[number]

/**
 * The signature every layout fits once its elements are numbers.
 *
 * `float64ArrayDeque` stores numbers only, so the one signature both layouts
 * share is the number one: `arrayDeque` fits it at `A = number`. That keeps a
 * single table a test, benchmark, or caller can sweep.
 */
export interface DequeFactory {
  (options?: DequeOptions<number>): Deque<number>
}

/**
 * The most elements a deque can hold: `2 ** 30`. Storage is a power-of-two
 * ring, and this bound keeps every wrapped index a non-negative 32-bit
 * integer.
 *
 * It is an upper bound, not a promise: a runtime may refuse to allocate
 * storage this large, as Bun does for a `Float64Array` of `2 ** 30`
 * elements, and a push then throws `MAX_CAPACITY_EXCEEDED`. `arrayDeque`
 * stops at `2 ** 25` elements for the same reason.
 */
export const DEQUE_MAX_CAPACITY: number = 2 ** 30
