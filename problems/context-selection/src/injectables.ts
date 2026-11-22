import { arrayDeque, type Deque } from 'knotkit/deque'
import { type BinaryHeap, makeOrder, maxBinaryHeap } from 'knotkit/heap'

export { DEQUE_MAX_CAPACITY } from 'knotkit/deque'

export function arrivalWindow<A extends object>(width: number): Deque<A> {
  return arrayDeque({ capacity: width })
}

export function densityHeap<A>(compare: (a: A, b: A) => number, entries: Iterable<A>): BinaryHeap<A> {
  return maxBinaryHeap(makeOrder(compare), entries)
}
