/*
 * Array layout for a k-ary heap, drawn for minKHeap(3, numberOrder, [30, 1, 50, 20]):
 *
 *   index:  0    1    2    3
 *   value:  1    30   50   20
 *
 *   tree (k = 3, up to three children per node):     1
 *                                                   / | \
 *                                                 30  50  20
 *
 * The j-th (0-based) child of node i lives at k*i + j + 1, so the parent of
 * node i is Math.floor((i - 1) / k). Index arithmetic deliberately uses
 * Math.floor division and plain multiplication rather than >>/| 0/<<, which
 * coerce to signed 32-bit integers and wrap for arrays larger than 2^31
 * elements.
 *
 * Compared to a binary heap, higher arity flattens the tree — sift-up and
 * sift-down traverse fewer levels, O(log_k n) — but each sift-down level
 * must scan all k children to find the one to promote, so a push/pop costs
 * O(k log_k n) comparisons. Binary wins when comparisons are cheap and the
 * array is small; higher arities trade more comparisons per level for a
 * shallower tree, which can pay off when the value moved is large or cache
 * behavior dominates.
 */

import { HeapInvalidInputError } from './errors'
import { assembleHeap, directionOf } from './binary-heap'
import { type InternalState, readInternalState } from './internal/state'
import type { BinaryHeap } from './binary-heap'
import type { Order } from './order'
import { assertArity, buildKHeap as floydBuildKHeap } from './internal/heap-kernel'

/**
 * A mutable k-ary heap: like a binary heap, but every node holds up to `k`
 * children. The extreme element under the factory's order sits at the root,
 * and `pop` extracts in that direction — minimum first for `'k-min'`,
 * maximum first for `'k-max'`.
 *
 * All implementations mutate in place. Duplicate elements are allowed;
 * elements that compare equal have unspecified relative extraction order.
 *
 * The type parameter is invariant: a mutable container both consumes and
 * produces `A`, so `KHeap<Dog>` must not be assignable to `KHeap<Animal>`.
 *
 * The order supplied at construction must be total, deterministic, pure, and
 * non-throwing, and elements must not mutate order-relevant fields while
 * resident; violating either can leave the structure permanently
 * inconsistent with no error signal.
 */
export interface KHeap<in out A> {
  /** Storage layout and extraction direction. Either `'k-min'` or `'k-max'`. */
  readonly kind: KHeapKind
  /** Number of children per node, fixed at construction. */
  readonly arity: number
  /** Number of elements. O(1). The heap is empty when this is `0`. */
  readonly size: number
  /**
   * Return the extreme element without removing it. O(1).
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  readonly peek: () => A
  /**
   * Remove and return the extreme element — the minimum for min kinds, the
   * maximum for max kinds, under the factory order. O(k log_k n).
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  readonly pop: () => A
  /**
   * Return the current root and replace it with the supplied value, preserving size. O(k log_k n).
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  readonly replaceRoot: (value: A) => A
  /**
   * Insert an element and restore the heap invariant. O(log_k n) — sift-up
   * compares once per level, and a k-ary tree has fewer levels than a
   * binary one.
   *
   * Declared in property syntax for the same reason as `BinaryHeap#push`:
   * method-syntax bivariance would let `KHeap<Dog>` widen into
   * `Heap<Animal>` through the union's apparent members.
   */
  readonly push: (value: A) => void
  /**
   * Remove every element, keeping the kind, arity, and order. O(1): the
   * backing array is truncated.
   *
   * Property syntax for the same variance reason as {@link push}.
   */
  readonly clear: () => void
  /**
   * Walk the elements lazily in internal heap-array order, which is neither
   * sorted nor insertion order: the extreme element comes first and every
   * parent precedes its children. O(n) for a full walk, O(1) extra space.
   * Does not mutate the heap. The walk reads the live array, so changing
   * the heap while a walk is open is unsupported: the walk still ends, but
   * which elements it yields is unspecified.
   *
   * Property syntax for the same variance reason as {@link push}.
   */
  readonly values: () => IterableIterator<A>
  /** The same walk as {@link values}, as the same function, so `for (const value of heap)` works. */
  readonly [Symbol.iterator]: () => IterableIterator<A>
}

/**
 * Every k-ary-heap layout this package provides, as a runtime value.
 *
 * Exported for the same reason as `BINARY_HEAP_KINDS`. `__K_HEAP_LAYOUTS` in
 * `layouts.ts` is the matching construction table.
 */
export const K_HEAP_KINDS = ['k-min', 'k-max'] as const

/** Storage layouts and extraction directions of the k-ary heap factories. */
export type KHeapKind = (typeof K_HEAP_KINDS)[number]

/**
 * Narrow an untrusted value to a {@link KHeapKind}, against
 * {@link K_HEAP_KINDS} rather than a second copy of the list. Internal to this
 * package: deserialization is the only caller.
 */
export function isKHeapKind(value: unknown): value is KHeapKind {
  return K_HEAP_KINDS.some((kind) => kind === value)
}

/**
 * Create a {@link KHeap} of arity `k` from an order and an optional iterable
 * of items.
 *
 * Separate from `BinaryHeapFactory` because the arity is a construction
 * parameter rather than part of the kind: `KHeapKind` records the direction,
 * not `k`.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not an
 * integer of at least 2.
 */
export type KHeapFactory = <A>(k: number, order: Order<A>, items?: Iterable<A>) => KHeap<A>

/** Any heap this package ships: binary or k-ary, min or max. */
export type Heap<A> = BinaryHeap<A> | KHeap<A>

/**
 * Read the {@link InternalState} backing a {@link KHeap}. Internal to this
 * package; `./serialization.ts` and the k-heap tests call it. Same bridge
 * key as the binary heap (see `./binary-heap.ts` for the realm/duplicate-copy
 * reasoning); only the static type differs.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `heap`
 * was not produced by this package's own factories.
 */
export function getInternalState<A>(heap: KHeap<A>): InternalState<A> {
  return readInternalState<A>(heap)
}

/**
 * Build the `KHeap<A>` object around `nodes`, its order, and its state.
 * The nodes are assumed to already satisfy the heap invariant: this
 * function never heapifies. Shared by the public factories (which
 * Floyd-build first) and {@link restoreKHeap} (which validates instead).
 * Delegates to the shared assembler with the k-ary layout and caller's order.
 */
function assembleKHeap<A>(kind: KHeapKind, k: number, order: Order<A>, state: InternalState<A>): KHeap<A> {
  return assembleHeap({ kind, arity: k }, order, state)
}

/**
 * Create a {@link KHeap} for a `kind`, optionally pre-populated from an
 * iterable. The iterable is copied, then heapified in place with Floyd's
 * bottom-up O(n) method — one `siftDown` per non-leaf, no per-element
 * `siftUp`.
 *
 * @param k - Arity: children per node. Must be a safe integer >= 2.
 * @param order - Total ordering over the elements.
 * @param items - Optional initial elements, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not a
 * safe integer of at least 2. Thrown before any allocation, so a rejected
 * heap leaves nothing behind.
 */
function createKHeap<A>(kind: KHeapKind, k: number, order: Order<A>, items?: Iterable<A>): KHeap<A> {
  assertArity(k, HeapInvalidInputError)

  const nodes: A[] = items === undefined ? [] : [...items]
  const state: InternalState<A> = { nodes }

  floydBuildKHeap(nodes, order, directionOf(kind), k)

  return assembleKHeap(kind, k, order, state)
}

/**
 * Create a min k-ary heap: the smallest element per `order` is at the root,
 * and `pop` extracts in ascending order.
 *
 * @example
 * ```ts
 * const heap = minKHeap(4, numberOrder, [30, 1, 50, 20])
 * heap.peek() // 1
 * ```
 *
 * @param k - Arity: children per node. Must be a safe integer >= 2.
 * @param order - Total ordering over the elements.
 * @param items - Optional initial elements, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not a
 * safe integer of at least 2.
 */
export function minKHeap<A>(k: number, order: Order<A>, items?: Iterable<A>): KHeap<A> {
  return createKHeap('k-min', k, order, items)
}

/**
 * Create a max k-ary heap: the largest element per `order` is at the root,
 * and `pop` extracts in descending order.
 *
 * @example
 * ```ts
 * const heap = maxKHeap(4, numberOrder, [30, 1, 50, 20])
 * heap.peek() // 50
 * ```
 *
 * @param k - Arity: children per node. Must be a safe integer >= 2.
 * @param order - Total ordering over the elements.
 * @param items - Optional initial elements, in iteration order.
 *
 * @throws {HeapInvalidInputError} With code `INVALID_ARITY` when `k` is not a
 * safe integer of at least 2.
 */
export function maxKHeap<A>(k: number, order: Order<A>, items?: Iterable<A>): KHeap<A> {
  return createKHeap('k-max', k, order, items)
}

/**
 * Rebuild a {@link KHeap} around a node array that already satisfies the
 * heap invariant under `order` in the direction `kind` fixes. Internal to
 * this package; `./serialization.ts` calls it after validating a payload,
 * so the restored layout is exactly the array it was handed — never
 * reheapified.
 *
 * The array is captured by reference, not copied: it becomes the heap's
 * internal storage, and mutating it afterwards is unsupported.
 */
export function restoreKHeap<A>(kind: KHeapKind, k: number, order: Order<A>, nodes: A[]): KHeap<A> {
  assertArity(k, HeapInvalidInputError)

  const state: InternalState<A> = { nodes }

  return assembleKHeap(kind, k, order, state)
}
