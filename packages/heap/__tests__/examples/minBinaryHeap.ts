import { minBinaryHeap, numberOrder } from 'knotkit/heap'

/** Drain a min heap: each `pop` returns the smallest value still stored. */
export default function example(): number[] {
  const heap = minBinaryHeap(numberOrder, [30, 1, 50, 20])

  return [heap.pop(), heap.pop(), heap.pop(), heap.pop()]
}
