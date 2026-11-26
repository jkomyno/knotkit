import { denseIntegerMinPriorityQueue, numberOrder } from 'knotkit/heap'

/** Vertex ids 0..3 queued by distance; decrease-key on vertex 2, then drain the ids. */
export default function example(): number[] {
  const queue = denseIntegerMinPriorityQueue(4, numberOrder, [
    [7, 0],
    [2, 1],
    [5, 2],
  ])

  queue.updateKey(1, 2)
  return [queue.pop(), queue.pop(), queue.pop()]
}
