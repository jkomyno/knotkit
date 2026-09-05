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
 * moves the last element to the root, and settles it by bottom-up root
 * descent — a hole drops to a leaf, then the saved root inserts upward (see
 * ./internal/heap-kernel.ts). Both paths use the hole technique (see
 * ./internal/heap-kernel.ts): the settled value is held aside while each
 * displaced element moves with a single write, and one final write places
 * the held value.
 */

import { HeapInvalidInputError } from './errors'
import type { Order } from './order'
import type { Heap, KHeap, KHeapKind } from './k-heap'
import {
  type Direction,
  buildBinaryHeap as floydBuildBinary,
  settleBinaryRoot,
  settleKRoot,
  siftUpBinary,
  siftUpK,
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
   * maximum for max kinds, under the factory order. O(log n).
   *
   * Property syntax for the same variance reason as {@link push}.
   *
   * @throws {HeapInvalidInputError} With code `EMPTY` when the heap is empty.
   */
  readonly pop: () => A
  /**
   * Insert an element and restore the heap invariant. O(log n).
   *
   * Declared in property syntax on purpose: method-syntax parameters compare
   * bivariantly, which would let `BinaryHeap<Dog>` widen into
   * `Heap<Animal>` through the union's apparent members and defeat the
   * invariance `in out A` exists to enforce. Property syntax keeps the
   * parameter contravariant under `strictFunctionTypes`. Every callable
   * member is declared the same way, so the interface reads uniformly.
   */
  readonly push: (value: A) => void
}

/**
 * Every binary-heap layout this package provides, as a runtime value.
 *
 * Exported so a caller can enumerate the directions exhaustively without
 * restating them, and so {@link BinaryHeapKind} is derived from the list
 * rather than duplicating it. `BINARY_HEAP_LAYOUTS` in `layouts.ts` is the
 * matching construction table.
 */
export const BINARY_HEAP_KINDS = ['binary-min', 'binary-max'] as const

/** Storage layouts and extraction directions of the binary heap factories. */
export type BinaryHeapKind = (typeof BINARY_HEAP_KINDS)[number]

/**
 * Narrow an untrusted value to a {@link BinaryHeapKind}, against
 * {@link BINARY_HEAP_KINDS} rather than a second copy of the list. Internal to
 * this package: deserialization is the only caller.
 */
export function isBinaryHeapKind(value: unknown): value is BinaryHeapKind {
  return BINARY_HEAP_KINDS.some((kind) => kind === value)
}

/**
 * Create a {@link BinaryHeap} from an order and an optional iterable of
 * items, bulk-built in O(n) when the items are supplied.
 */
export type BinaryHeapFactory = <A>(order: Order<A>, items?: Iterable<A>) => BinaryHeap<A>

/**
 * The state a {@link BinaryHeap} closure holds, gathered into one shape so
 * `serializeHeap`/`deserializeHeap` (`./serialization.ts`) can read and
 * rebuild it without the public `BinaryHeap<A>` interface exposing any of it.
 * The node array *is* the whole state for a plain heap.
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
 * Derive the direction once per heap: min kinds fire when the parent is
 * greater, max kinds when it is smaller. Passed straight into the
 * `order`-direct kernels so every sift comparison calls `order` once,
 * instead of calling a `shouldSwap` closure that itself calls `order`.
 *
 * Shared by both plain layouts: binary and k-ary kinds encode direction in
 * their `-min`/`-max` suffix, so this is the single kind→direction rule.
 * Factory-time only; never called inside a sift loop.
 */
export function directionOf(kind: BinaryHeapKind | KHeapKind): Direction {
  return kind === 'binary-min' || kind === 'k-min' ? 1 : -1
}

/**
 * Build the `BinaryHeap<A>` object and its methods around `nodes`, its
 * order, and its state, attaching the state under
 * {@link INTERNAL_STATE_KEY}. The nodes are assumed to already satisfy the
 * heap invariant: this function never heapifies. Shared by the public
 * factories (which Floyd-build first) and {@link restoreBinaryHeap} (which
 * validates instead).
 */
function assembleBinaryHeap<A>(kind: BinaryHeapKind, order: Order<A>, state: InternalState<A>): BinaryHeap<A> {
  return assembleHeap({ kind }, order, state)
}

/**
 * Build public heap methods with direct kernel calls. K-ary callers include
 * `arity` in `layout`; binary callers pass only `kind`.
 */
export function assembleHeap<A>(
  layout: { readonly kind: BinaryHeapKind },
  order: Order<A>,
  state: InternalState<A>,
): BinaryHeap<A>
export function assembleHeap<A>(
  layout: { readonly kind: KHeapKind; readonly arity: number },
  order: Order<A>,
  state: InternalState<A>,
): KHeap<A>
export function assembleHeap<A>(
  layout: { readonly kind: BinaryHeapKind } | { readonly kind: KHeapKind; readonly arity: number },
  order: Order<A>,
  state: InternalState<A>,
): Heap<A> {
  const { nodes } = state
  const arity = 'arity' in layout ? layout.arity : undefined
  const direction: Direction = directionOf(layout.kind)
  // Select once per heap. The k-ary kernel uses the fourth argument for
  // arity; the binary kernel ignores it.
  const settleRoot = arity === undefined ? settleBinaryRoot<A> : settleKRoot<A>
  const branching = arity ?? 2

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

    // Read before popping so A may include undefined without using the
    // popped value as an emptiness sentinel. Native pop truncates the array;
    // the size guard decides whether the last element needs sifting.
    if (nodes.length > 1) {
      const last = nodes[nodes.length - 1]
      nodes.pop()
      nodes[0] = last
      settleRoot(nodes, order, direction, branching)
    } else {
      nodes.pop()
    }

    return root
  }

  // Keep layout dispatch out of repeated pushes, without another wrapper call.
  const push =
    arity === undefined
      ? (value: A): void => {
          nodes.push(value)
          siftUpBinary(nodes, order, direction, nodes.length - 1)
        }
      : (value: A): void => {
          nodes.push(value)
          siftUpK(nodes, order, direction, arity, nodes.length - 1)
        }

  // Explicit literal shapes let repeated factory calls share a layout while
  // preserving each variant's fields and their enumeration order.
  const heap: Heap<A> =
    'arity' in layout
      ? {
          kind: layout.kind,
          arity: layout.arity,
          get size(): number {
            return nodes.length
          },
          peek,
          pop,
          push,
        }
      : {
          kind: layout.kind,
          get size(): number {
            return nodes.length
          },
          peek,
          pop,
          push,
        }

  attachState(heap, state)

  return heap
}

function attachState<A>(heap: object, state: InternalState<A>): void {
  // Non-enumerable: excluded from `Object.keys`, `for...in`, `JSON.stringify`,
  // and object-spread/`Object.assign` copies of `heap`, so it does not leak
  // into the public surface those operations observe.
  Object.defineProperty(heap, INTERNAL_STATE_KEY, {
    value: state,
    enumerable: false,
  })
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

  floydBuildBinary(nodes, order, directionOf(kind))

  return assembleBinaryHeap(kind, order, state)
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

  return assembleBinaryHeap(kind, order, state)
}
