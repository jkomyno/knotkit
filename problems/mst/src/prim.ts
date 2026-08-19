import { MstInvalidInputError } from './errors'
import type { Graph } from './graph'
import type { PriorityQueueFactory } from './injection'
import { type MstResult, NO_PARENT } from './mst-result'
import { weightOrder } from './weight-order'

/** Dependencies {@link prim} takes by injection. */
export interface PrimOptions {
  /** Builds the min priority queue the algorithm runs over. */
  readonly priorityQueue: PriorityQueueFactory
}

/** Seed every vertex: the source at key `0`, everything else at `Infinity`. */
function* seedEntries(vertexCount: number, source: number): IterableIterator<readonly [number, number]> {
  yield [0, source]

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (vertex !== source) {
      yield [Number.POSITIVE_INFINITY, vertex]
    }
  }
}

/**
 * Compute a minimum spanning tree of `graph` with Prim's algorithm, running
 * over whichever priority-queue layout `options.priorityQueue` builds.
 *
 * Eager (decrease-key), not lazy: all `n` vertices are seeded into the queue
 * up front (source at key `0`, the rest at `Infinity`) and each relaxation
 * calls `updateKey` rather than pushing a duplicate. Two reasons. Knotkit's
 * priority queues reject duplicate values outright, so the lazy variant would
 * need a parallel staleness filter. And `updateKey` is precisely the
 * operation that distinguishes an *indexed* priority queue from a plain heap,
 * so a lazy formulation would stop measuring the thing under test. Seeding in
 * one bulk construction also lets the implementation Floyd-heapify in O(n)
 * instead of paying `n` sift-ups.
 *
 * Runs in `O(m log n)` over a binary layout and `O(m log_k n + n k log_k n)`
 * over arity `k`. The k-ary tree is shallower, so decrease-key gets cheaper
 * while each pop's sift-down compares up to `k` children per level. Which
 * side wins for a real graph's access pattern is the constant factor this
 * package's benchmark exists to measure.
 *
 * Does not mutate `graph`.
 *
 * @throws {MstInvalidInputError} With code `EMPTY_GRAPH` when the graph has
 * no vertices, or `DISCONNECTED_GRAPH` when it has more than one component.
 */
export function prim(graph: Graph, options: PrimOptions): MstResult {
  const { vertexCount, offsets, targets, weights } = graph

  if (vertexCount === 0) {
    throw new MstInvalidInputError('EMPTY_GRAPH', 'A minimum spanning tree is undefined for a graph with no vertices')
  }

  const parents = new Int32Array(vertexCount).fill(NO_PARENT)

  if (vertexCount === 1) {
    return { weight: 0, parents }
  }

  const source = 0
  const queue = options.priorityQueue(weightOrder, seedEntries(vertexCount, source))
  // A typed-array flag beats `queue.has(vertex)` in the hottest loop here, and says
  // the same thing: eager seeding puts every vertex in the queue up front, so
  // "not resident" and "already visited" describe the same set.
  const visited = new Uint8Array(vertexCount)
  let weight = 0

  while (!queue.isEmpty()) {
    const [key, vertex] = queue.popEntry()

    // Popping an infinite key means no unvisited vertex is adjacent to the
    // tree built so far, while unvisited vertices remain. That is the
    // definition of a disconnected graph. Detecting it here rather than after the drain
    // stops the walk at the first component boundary.
    if (key === Number.POSITIVE_INFINITY) {
      throw new MstInvalidInputError(
        'DISCONNECTED_GRAPH',
        `Graph is disconnected: vertex ${vertex} is unreachable from vertex ${source}`,
      )
    }

    visited[vertex] = 1
    weight += key

    for (let slot = offsets[vertex]; slot < offsets[vertex + 1]; slot += 1) {
      const neighbour = targets[slot]

      // Self-loops land here with `neighbour === vertex`, already visited, so
      // they are rejected structurally rather than by a special case.
      if (visited[neighbour] === 1) {
        continue
      }

      const candidate = weights[slot]

      if (candidate < queue.keyOf(neighbour)) {
        queue.updateKey(candidate, neighbour)
        parents[neighbour] = vertex
      }
    }
  }

  return { weight, parents }
}
