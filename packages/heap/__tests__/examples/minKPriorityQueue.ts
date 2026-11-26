import { minKPriorityQueue, numberOrder } from 'knotkit/heap'

/** A 4-ary indexed min queue: decrease-key costs one shallow sift-up. */
export default function example(): string[] {
  const queue = minKPriorityQueue(4, numberOrder, [
    [5, 'a'],
    [1, 'b'],
    [3, 'c'],
  ])

  queue.updateKey(0, 'a')
  return [queue.pop(), queue.pop(), queue.pop()]
}
