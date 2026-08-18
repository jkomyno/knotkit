/*
 * Array layout, drawn for minBinaryHeap(numberOrder, [30, 1, 50, 20]):
 *
 *   index:  0    1    2    3
 *   value:  1    30   50   20
 *
 *   tree:      1
 *            /   \
 *          30     50
 *         /
 *        20
 *
 * The children of node i live at 2i + 1 and 2i + 2, so the parent of node i
 * is (i - 1) >>> 1. The binary sift kernels use the unsigned shift — safe
 * for every index a JavaScript array can hold, because array length is
 * bounded by 2^32 - 1 — while the k-ary kernels keep Math.floor division
 * (see ./internal/heap-kernel.ts for the full rationale).
 *
 * `push` appends at the end and sifts the new leaf up; `pop` saves the root,
 * moves the last element to the root, and sifts it down. Both sifts use the
 * hole technique (see ./internal/heap-kernel.ts): the settled value is held
 * aside while each displaced element moves with a single write, and one final
 * write places the held value.
 */

import { HeapInvalidInputError } from './errors'
import type { Order } from './order'
import {
  type ShouldSwap,
  buildBinaryHeap as floydBuildBinary,
  siftDownBinary,
  siftUpBinary,
} from './internal/heap-kernel'

/**
 * A mutable binary heap: the extreme element under the factory's order sits
 * at the root, and `pop` extracts in that direction — minimum first for
 * `'binary-min'`, maximum first for `'binary-max'`.
 *
 * All implementations mutate in place. Duplicate elements are allowed;
 * elements that compare equal have unspecified relative extraction order.
 *
 * The type parameter is invariant: a mutable container both consumes and
 * produces `A`, so `BinaryHeap<Dog>` must not be assignable to
 * `BinaryHeap<Animal>` — that would allow pushing a `Cat` into a structure
 * typed as holding only dogs.
 *
 * The order supplied at construction must be total, deterministic, pure, and
 * non-throwing, and elements must not mutate order-relevant fields while
 * resident; violating either can leave the structure permanently
 * inconsistent with no error signal.
 */
export interface BinaryHeap<in out A> {
  /** Storage layout and extraction direction. Either `'binary-min'` or `'binary-max'`. */
  readonly kind: BinaryHeapKind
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
   * maximum for max kinds, under the factory order. O(log n).
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  pop(): A
  /**
   * Insert an element and restore the heap invariant. O(log n).
   *
   * Declared in property syntax on purpose: method-syntax parameters compare
   * bivariantly, which would let `BinaryHeap<Dog>` widen into
   * `Heap<Animal>` through the union's apparent members and defeat the
   * invariance `in out A` exists to enforce. Property syntax keeps the
   * parameter contravariant under `strictFunctionTypes`.
   */
  push: (value: A) => void
}

/** Storage layouts and extraction directions of the binary heap factories. */
export type BinaryHeapKind = 'binary-min' | 'binary-max'

/**
 * The state a {@link BinaryHeap} closure holds, gathered into one shape so
 * `serialize`/`deserializeHeap` (`./serialization.ts`, landed in a later
 * unit) can read and rebuild it without the public `BinaryHeap<A>` interface
 * exposing any of it. The node array *is* the whole state for a plain heap.
 */
export interface InternalState<A> {
  /** The node array in internal heap order. Mutated in place by the heap's methods. */
  readonly nodes: A[]
}

/**
 * Key under which {@link assembleBinaryHeap} attaches a {@link BinaryHeap}'s
 * {@link InternalState} directly to the returned object, read back by
 * {@link getInternalState}.
 *
 * This is the mechanism chosen so serialization can reach state that has no
 * place in the public interface, without widening that interface or
 * resorting to `instanceof`-style dispatch. Only `./serialization.ts` is
 * expected to call the two functions below; nothing here is re-exported
 * from `src/index.ts`.
 *
 * `Symbol.for` (the global symbol registry), not a plain module-scoped
 * `Symbol()` or a module-scoped `WeakMap`, because either of those is keyed
 * to *this specific loaded copy* of the module: two copies of
 * `@knotkit/heap` loaded into the same realm (a hoisting mismatch, a
 * bundler duplicating the package) would each mint a distinct plain symbol
 * or `WeakMap`, so a heap built by one copy would fail `getInternalState`
 * under the other. `Symbol.for` resolves to the same symbol value across
 * every module copy in the same realm, matching this repo's own convention
 * of dispatching on a serializable discriminant rather than on identity
 * that "does not survive serialization, realms, or duplicate bundle
 * copies."
 *
 * Reading or writing state through this key is unsupported and unversioned:
 * only `deserializeHeap()` validates untrusted input, so mutating state
 * reached this way can silently break an invariant the heap's methods
 * assume.
 */
const INTERNAL_STATE_KEY = Symbol.for('@knotkit/heap/internal-state@1')

interface WithInternalState<A> {
  [INTERNAL_STATE_KEY]?: InternalState<A>
}

/**
 * Read whatever {@link InternalState} a structure carries under the
 * package-wide bridge key. Shared by the per-layout `getInternalState`
 * wrappers (`./binary-heap.ts`, `./k-heap.ts`); only `./serialization.ts`
 * and tests call those wrappers.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when
 * `structure` was not produced by this package's own factories.
 */
export function readInternalState<A>(structure: object): InternalState<A> {
  const state = (structure as WithInternalState<A>)[INTERNAL_STATE_KEY]

  if (state === undefined) {
    throw new HeapInvalidInputError(
      'FOREIGN_STRUCTURE',
      'No internal state registered for this structure: it was not produced by the @knotkit/heap factories',
    )
  }

  return state
}

/**
 * Read the {@link InternalState} backing a {@link BinaryHeap}. Internal to
 * this package; only `./serialization.ts` calls it.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `heap`
 * was not produced by this module's own factories.
 */
export function getInternalState<A>(heap: BinaryHeap<A>): InternalState<A> {
  return readInternalState<A>(heap)
}

/**
 * Derive the direction-specific swap predicate once per heap: min kinds
 * fire when the parent is greater, max kinds when it is smaller, so no
 * hot-path comparison pays a `reverseOrder` wrapper call.
 */
function createShouldSwap<A>(kind: BinaryHeapKind, order: Order<A>): ShouldSwap<A> {
  const direction: 1 | -1 = kind === 'binary-min' ? 1 : -1

  return (parent: A, child: A): boolean => order(parent, child) === direction
}

/**
 * Build the `BinaryHeap<A>` object and its methods around `nodes`, its
 * predicate, and its state, attaching the state under
 * {@link INTERNAL_STATE_KEY}. The nodes are assumed to already satisfy the
 * heap invariant: this function never heapifies. Shared by the public
 * factories (which Floyd-build first) and {@link restoreBinaryHeap} (which
 * validates instead).
 */
function assembleBinaryHeap<A>(
  kind: BinaryHeapKind,
  shouldSwap: ShouldSwap<A>,
  state: InternalState<A>,
): BinaryHeap<A> {
  const siftUp = (nodes: A[], index: number) => siftUpBinary(nodes, shouldSwap, index)
  const siftDown = (nodes: A[], index: number) => siftDownBinary(nodes, shouldSwap, index)

  return assembleHeap(kind, undefined, { siftUp, siftDown }, state)
}

/**
 * The shared heap assembler both layouts funnel through: methods over the
 * node array plus the layout-specific sift closures and an optional arity.
 * `siftUp`/`siftDown` are passed as already-bound closures so this function
 * stays layout-agnostic. Exported for `./k-heap.ts`, which binds the k-ary
 * kernels the same way; the return type carries an optional `arity` so the
 * k-ary cast at the call site stays honest.
 */
export function assembleHeap<A>(
  kind: string,
  arity: number | undefined,
  sift: {
    readonly siftUp: (nodes: A[], index: number) => void
    readonly siftDown: (nodes: A[], index: number) => void
  },
  state: InternalState<A>,
): BinaryHeap<A> & { readonly arity?: number } {
  const { nodes } = state
  const { siftUp, siftDown } = sift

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
      nodes[0] = last
      siftDown(nodes, 0)
    } else {
      nodes.length = 0
    }

    return root
  }

  function push(value: A): void {
    nodes.push(value)
    siftUp(nodes, nodes.length - 1)
  }

  const heap: BinaryHeap<A> & { readonly arity?: number } = {
    kind: kind as BinaryHeapKind,
    ...(arity === undefined ? {} : { arity }),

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
  // into the public surface those operations observe.
  Object.defineProperty(heap, INTERNAL_STATE_KEY, {
    value: state,
    enumerable: false,
  })

  return heap
}

/**
 * Create a {@link BinaryHeap} for a `kind`, optionally pre-populated from an
 * iterable. The iterable is copied, then heapified in place with Floyd's
 * bottom-up O(n) method — one `siftDown` per non-leaf, no per-element
 * `siftUp`.
 */
function createBinaryHeap<A>(kind: BinaryHeapKind, order: Order<A>, items?: Iterable<A>): BinaryHeap<A> {
  const nodes: A[] = items === undefined ? [] : [...items]
  const state: InternalState<A> = { nodes }
  const shouldSwap = createShouldSwap(kind, order)

  floydBuildBinary(nodes, shouldSwap)

  return assembleBinaryHeap(kind, shouldSwap, state)
}

/**
 * Create a min binary heap: the smallest element per `order` is at the root,
 * and `pop` extracts in ascending order.
 *
 * @example
 * ```ts
 * const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])
 * heap.peek() // 1
 * ```
 *
 * @param order - Total ordering over the elements.
 * @param items - Optional initial elements, in iteration order.
 */
export function minBinaryHeap<A>(order: Order<A>, items?: Iterable<A>): BinaryHeap<A> {
  return createBinaryHeap('binary-min', order, items)
}

/**
 * Create a max binary heap: the largest element per `order` is at the root,
 * and `pop` extracts in descending order.
 *
 * @example
 * ```ts
 * const heap = maxBinaryHeap(numberOrder, [30, 1, 50, 20])
 * heap.peek() // 50
 * ```
 *
 * @param order - Total ordering over the elements.
 * @param items - Optional initial elements, in iteration order.
 */
export function maxBinaryHeap<A>(order: Order<A>, items?: Iterable<A>): BinaryHeap<A> {
  return createBinaryHeap('binary-max', order, items)
}

/**
 * Rebuild a {@link BinaryHeap} around a node array that already satisfies
 * the heap invariant under `order` in the direction `kind` fixes. Internal
 * to this package; `./serialization.ts` calls it after validating a payload,
 * so the restored layout is exactly the array it was handed — never
 * reheapified.
 *
 * The array is captured by reference, not copied: it becomes the heap's
 * internal storage, and mutating it afterwards is unsupported.
 */
export function restoreBinaryHeap<A>(kind: BinaryHeapKind, order: Order<A>, nodes: A[]): BinaryHeap<A> {
  const state: InternalState<A> = { nodes }

  return assembleBinaryHeap(kind, createShouldSwap(kind, order), state)
}
