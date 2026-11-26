import { maxBinaryHeap, numberOrder } from 'knotkit/heap'

/** Take the two largest values without sorting the rest. */
export default function example(): { largest: number[]; remaining: number } {
  const heap = maxBinaryHeap(numberOrder, [30, 1, 50, 20])

  return { largest: [heap.pop(), heap.pop()], remaining: heap.size }
}
