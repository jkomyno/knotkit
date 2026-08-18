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
import { type InternalState, readInternalState } from './binary-heap'
import type { BinaryHeap } from './binary-heap'
import type { Order } from './order'
import { type HeapDriver, buildHeap, siftDown, siftUp } from './internal/heap-kernel'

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
  /** Number of elements. O(1). */
  readonly size: number
  /** Return `true` when the heap holds no elements. O(1). */
  isEmpty(): boolean
  /**
   * Return the extreme element without removing it. O(1).
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  peek(): A
  /**
   * Remove and return the extreme element — the minimum for min kinds, the
   * maximum for max kinds, under the factory order. O(k log_k n).
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  pop(): A
  /**
   * Insert an element and restore the heap invariant. O(k log_k n) — sift-up
   * compares once per level.
   *
   * Declared in property syntax for the same reason as `BinaryHeap#push`:
   * method-syntax bivariance would let `KHeap<Dog>` widen into
   * `Heap<Animal>` through the union's apparent members.
   */
  push: (value: A) => void
}

/** Storage layouts and extraction directions of the k-ary heap factories. */
export type KHeapKind = 'k-min' | 'k-max'

/** Any heap this package ships: binary or k-ary, min or max. */
export type Heap<A> = BinaryHeap<A> | KHeap<A>

/** Whether `k` is usable as an arity: a safe integer of at least 2. */
function isValidArity(k: number): boolean {
  return Number.isSafeInteger(k) && k >= 2
}

/** Assert {@link isValidArity}, naming the rejected value. */
function assertArity(k: number): void {
  if (!isValidArity(k)) {
    throw new HeapInvalidInputError('INVALID_ARITY', `Arity must be a safe integer >= 2, got ${String(k)}`)
  }
}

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
 * Build the driver for a k-ary layout over `nodes`: `shouldSwap` is derived
 * once, direction-specific (min kinds fire when the parent is greater, max
 * kinds when it is smaller), so no hot-path comparison pays a `reverseOrder`
 * wrapper call. The `place` writer is a bare array write for a plain heap.
 */
function createKHeapDriver<A>(kind: KHeapKind, k: number, order: Order<A>, nodes: A[]): HeapDriver<A> {
  const direction: 1 | -1 = kind === 'k-min' ? 1 : -1

  return {
    nodes,
    shouldSwap: (parent: A, child: A): boolean => order(parent, child) === direction,
    arity: k,
    parentOf: (index: number): number => Math.floor((index - 1) / k),
    childAt: (index: number, child: number): number => k * index + child + 1,
    place: (index: number, value: A): void => {
      nodes[index] = value
    },
  }
}

/**
 * Build the `KHeap<A>` object and its methods around a driver and its state,
 * attaching the state under the package's internal-state key. The nodes are
 * assumed to already satisfy the heap invariant: this function never
 * heapifies. Shared by the public factories (which Floyd-build first) and
 * {@link restoreKHeap} (which validates instead).
 */
function buildKHeap<A>(kind: KHeapKind, k: number, driver: HeapDriver<A>, state: InternalState<A>): KHeap<A> {
  const { nodes, place } = driver

  function peek(): A {
    if (nodes.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Cannot peek an empty heap')
    }

    return nodes[0]
  }

  function pop(): A {
    if (nodes.length === 0) {
      throw new HeapInvalidInputError('EMPTY', 'Cannot pop from an empty heap')
    }

    const root = nodes[0]

    // A single-element heap is its own root: the array empties and nothing
    // needs sifting. For larger heaps the last element is read and the array
    // truncated, rather than `pop()`-ed, because the last element can
    // legitimately *be* `undefined` (element types may include it), so the
    // move-and-sift decision is guarded on size, never on the popped value.
    if (nodes.length > 1) {
      const last = nodes[nodes.length - 1]
      nodes.length -= 1
      place(0, last)
      siftDown(driver, 0)
    } else {
      nodes.length = 0
    }

    return root
  }

  function push(value: A): void {
    nodes.push(value)
    siftUp(driver, nodes.length - 1)
  }

  const heap: KHeap<A> = {
    kind,
    arity: k,

    get size(): number {
      return nodes.length
    },

    isEmpty(): boolean {
      return nodes.length === 0
    },

    peek,
    pop,
    push,
  }

  // Non-enumerable: excluded from `Object.keys`, `for...in`, `JSON.stringify`,
  // and object-spread/`Object.assign` copies of `heap`, so it does not leak
  // into the public surface those operations observe. Same key as the binary
  // heap: the bridge is package-wide, one symbol for every structure.
  Object.defineProperty(heap, Symbol.for('@knotkit/heap/internal-state@1'), {
    value: state,
    enumerable: false,
  })

  return heap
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
  assertArity(k)

  const nodes: A[] = items === undefined ? [] : [...items]
  const state: InternalState<A> = { nodes }
  const driver = createKHeapDriver(kind, k, order, nodes)

  buildHeap(driver)

  return buildKHeap(kind, k, driver, state)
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
  assertArity(k)

  const state: InternalState<A> = { nodes }

  return buildKHeap(kind, k, createKHeapDriver(kind, k, order, nodes), state)
}
