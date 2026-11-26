import { minKHeap, numberOrder } from 'knotkit/heap'

/** A 4-ary min heap: same contract as the binary heap, shallower tree. The arity comes first. */
export default function example(): { arity: number; drained: number[] } {
  const heap = minKHeap(4, numberOrder, [30, 1, 50, 20, 7])

  return { arity: heap.arity, drained: [heap.pop(), heap.pop(), heap.pop(), heap.pop(), heap.pop()] }
}
