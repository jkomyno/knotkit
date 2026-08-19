import {
  HeapInvalidInputError,
  type Heap,
  maxKPriorityQueue,
  maxPriorityQueue,
  type Order,
  makeOrder,
  maxBinaryHeap,
  maxKHeap,
  minBinaryHeap,
  minKHeap,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
  type PriorityQueue,
  reverseOrder,
} from 'src'

/**
 * One heap factory per row: both directions, the binary layout, and the
 * k-ary layout at two arities, so every property runs against all six.
 *
 * `make` constructs a `Heap<number>` from optional initial items — the k-ary
 * rows close over their arity. `effective` is the *effective* order of that
 * factory: the base order for min kinds, `reverseOrder` of it for max kinds.
 * Properties drive the reference model and every monotonicity assertion with
 * `effective`, never with the base order, so min and max rows run identical
 * assertions and differ only in direction.
 */
export type HeapFactoryRow = readonly [
  name: string,
  make: (items?: Iterable<number>) => Heap<number>,
  effective: Order<number>,
]

export const factories: readonly HeapFactoryRow[] = [
  ['minBinaryHeap', (items) => minBinaryHeap(numberOrder, items), numberOrder],
  ['maxBinaryHeap', (items) => maxBinaryHeap(numberOrder, items), reverseOrder(numberOrder)],
  ['minKHeap(2)', (items) => minKHeap(2, numberOrder, items), numberOrder],
  ['minKHeap(4)', (items) => minKHeap(4, numberOrder, items), numberOrder],
  ['maxKHeap(2)', (items) => maxKHeap(2, numberOrder, items), reverseOrder(numberOrder)],
  ['maxKHeap(4)', (items) => maxKHeap(4, numberOrder, items), reverseOrder(numberOrder)],
]

/**
 * One priority-queue factory per row: both directions and both layouts,
 * mirroring {@link factories}. `make` constructs a
 * `PriorityQueue<number, string>` from optional initial entries — the k-ary
 * rows close over their arity. `effective` is the factory's *effective* key
 * order: the base order for min kinds, `reverseOrder` of it for max kinds.
 * Every monotonicity and key-equality assertion runs under `effective`, so
 * min and max rows run identical assertions and differ only in direction.
 */
export type PqFactoryRow = readonly [
  name: string,
  make: (entries?: Iterable<readonly [number, string]>) => PriorityQueue<number, string>,
  effective: Order<number>,
]

export const pqFactories: readonly PqFactoryRow[] = [
  ['minPriorityQueue', (entries) => minPriorityQueue(numberOrder, entries), numberOrder],
  ['maxPriorityQueue', (entries) => maxPriorityQueue(numberOrder, entries), reverseOrder(numberOrder)],
  ['minKPriorityQueue(4)', (entries) => minKPriorityQueue(4, numberOrder, entries), numberOrder],
  ['maxKPriorityQueue(4)', (entries) => maxKPriorityQueue(4, numberOrder, entries), reverseOrder(numberOrder)],
]

/**
 * Send a serialized payload through JSON, the way a caller persisting one
 * would. Generic over the payload type, so the serialization suites can use
 * it against whichever payload shape they hold.
 */
export const throughJson = <T>(serialized: T): T =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(serialized)) as T

/**
 * Run `fn` and return the error it throws, so assertions on the error's shape
 * run unconditionally rather than inside a `try`/`catch` (which `expect`
 * cannot see into, and which vitest's `no-conditional-expect` rule flags).
 *
 * @throws {Error} When `fn` does not throw.
 */
export function captureError(fn: () => void): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }

  throw new Error('Expected function to throw')
}

/** Assert `fn` throws a `HeapInvalidInputError` carrying exactly `code`. */
export function expectInvalidInput(fn: () => void, code: string): void {
  const error = captureError(fn)

  expect(error).toBeInstanceOf(HeapInvalidInputError)
  expect((error as HeapInvalidInputError).code).toBe(code)
}

/**
 * Whether `values` never decreases front to back under `order` — the tie-
 * tolerant monotonicity check every drain assertion uses. A comparator that
 * violates transitivity can still answer single comparisons consistently,
 * but the arrangement it produces betrays it.
 */
export function isNondecreasing<T>(values: readonly T[], order: Order<T>): boolean {
  return values.every((value, index) => index === 0 || order(values[index - 1], value) !== 1)
}

/** Any structure drained through `pop` until empty — the heap contract. */
export interface PopDrainable<A> {
  isEmpty(): boolean
  pop(): A
}

/**
 * Drain `heap` via repeated `pop` until empty, preserving extraction order.
 * Generic over the drainable shape so it serves `BinaryHeap<A>`, `KHeap<A>`,
 * and the `Heap<A>` union alike.
 */
export function drain<A>(heap: PopDrainable<A>): A[] {
  const drained: A[] = []

  while (!heap.isEmpty()) {
    drained.push(heap.pop())
  }

  return drained
}

/** Any structure drained through `popEntry` until empty — the queue contract. */
export interface PopEntryDrainable<K, V> {
  isEmpty(): boolean
  popEntry(): readonly [K, V]
}

/**
 * Drain `queue` via repeated `popEntry` until empty, preserving extraction
 * order and returning the fresh `[key, value]` tuples the contract mints.
 */
export function drainEntries<K, V>(queue: PopEntryDrainable<K, V>): Array<readonly [K, V]> {
  const drained: Array<readonly [K, V]> = []

  while (!queue.isEmpty()) {
    drained.push(queue.popEntry())
  }

  return drained
}

/**
 * A total order on `number | undefined` that sorts `undefined` last —
 * `undefined` is a legitimate element (throwing EMPTY rather than returning
 * it is what makes it legal), and suites need an order that totally orders
 * it to exercise the size-only pop guard.
 */
export const undefinedLast: Order<number | undefined> = makeOrder((self, that) => {
  if (self === undefined) {
    return that === undefined ? 0 : 1
  }

  if (that === undefined) {
    return -1
  }

  return self < that ? -1 : self > that ? 1 : 0
})
