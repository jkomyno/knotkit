import { minBinaryHeap, numberOrder, reverseOrder } from 'knotkit/heap'

/** Flip an order: a min heap over the reversed order pops the largest value first. */
export default function example(): number[] {
  const heap = minBinaryHeap(reverseOrder(numberOrder), [2, 9, 4])

  return [heap.pop(), heap.pop(), heap.pop()]
}
