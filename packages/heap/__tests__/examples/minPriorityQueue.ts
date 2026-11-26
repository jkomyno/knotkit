import { minPriorityQueue, numberOrder } from 'knotkit/heap'

/** Decrease-key, as Dijkstra needs: a shorter distance to 'c' moves it to the front. */
export default function example(): (readonly [number, string])[] {
  const frontier = minPriorityQueue(numberOrder, [
    [5, 'a'],
    [1, 'b'],
    [3, 'c'],
  ])

  frontier.updateKey(0, 'c')
  return [frontier.popEntry(), frontier.popEntry(), frontier.popEntry()]
}
