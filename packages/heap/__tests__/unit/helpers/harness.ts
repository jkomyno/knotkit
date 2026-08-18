import { type Heap, type Order, maxBinaryHeap, maxKHeap, minBinaryHeap, minKHeap, numberOrder, reverseOrder } from 'src'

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
