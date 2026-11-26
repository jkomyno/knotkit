import { maxPriorityQueue, numberOrder } from 'knotkit/heap'

/** Re-prioritize a queued value in place: raising 'b' to 10 makes it the root. */
export default function example(): [string, number] {
  const queue = maxPriorityQueue(numberOrder, [
    [5, 'a'],
    [1, 'b'],
    [3, 'c'],
  ])

  queue.updateKey(10, 'b')
  return [queue.peek(), queue.keyOf('b')]
}
