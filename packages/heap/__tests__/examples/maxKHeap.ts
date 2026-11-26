import { maxKHeap, numberOrder } from 'knotkit/heap'

/** A 4-ary max heap: `replaceRoot` swaps the largest value out and returns it in one sift. */
export default function example(): number[] {
  const heap = maxKHeap(4, numberOrder, [30, 1, 50, 20])
  const displaced = heap.replaceRoot(5)

  return [displaced, heap.peek()]
}
