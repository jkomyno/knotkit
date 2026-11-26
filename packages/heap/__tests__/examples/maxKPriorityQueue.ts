import { maxKPriorityQueue, numberOrder } from 'knotkit/heap'

/** A 4-ary indexed max queue: `has` and `keyOf` answer by value identity. */
export default function example(): [string, boolean, number] {
  const queue = maxKPriorityQueue(4, numberOrder, [
    [5, 'a'],
    [1, 'b'],
  ])
  const first = queue.pop()

  return [first, queue.has('a'), queue.keyOf('b')]
}
