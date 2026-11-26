import { makeOrder, minBinaryHeap } from 'knotkit/heap'

/** Wrap a plain comparison as an `Order`, here by string length. */
export default function example(): string[] {
  const byLength = makeOrder<string>((self, that) => self.length - that.length)
  const heap = minBinaryHeap(byLength, ['ccc', 'a', 'bb'])

  return [heap.pop(), heap.pop(), heap.pop()]
}
