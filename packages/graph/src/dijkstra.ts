import { minPriorityQueue, numberOrder } from '@knotkit/heap'

import { GraphInvalidInputError } from './errors'
import type { Adjacency } from './graph'
import { viewOf } from './internal/storage'
import { assertVertex, describe } from './internal/validation'

/** Where a shortest-path search starts, where it may stop, and what an edge costs. */
export interface DijkstraOptions {
  /** Start vertices, all at distance `0`. */
  readonly sources: Iterable<number>
  /** Stop once this vertex's distance is final. Only vertices settled by then hold a distance. */
  readonly target?: number
  /**
   * The cost of walking one edge, in place of its stored weight. Called with
   * the edge's endpoints and stored weight (`1` when unweighted). Must return a
   * non-negative number.
   */
  readonly cost?: (from: number, to: number, weight: number) => number
}

/** A shortest-path search's answer, as arrays indexed by vertex. */
export interface DijkstraResult {
  /** The least total cost from the nearest source, or `Infinity` when unreached. */
  readonly distance: Float64Array
  /** The vertex each one was reached from on a cheapest path, or `-1` for a source and for an unreached vertex. */
  readonly parent: Int32Array
}

/**
 * Find the cheapest total cost from the nearest of `sources` to every vertex,
 * with Dijkstra's algorithm over `@knotkit/heap`'s indexed priority queue.
 * `O((n + m) log n)` time, `O(n)` extra memory.
 *
 * Named for the algorithm because it carries a precondition the caller must
 * check: every cost is non-negative. A stored negative weight with no `cost`
 * override fails the same way, when the search first walks that edge.
 *
 * @throws {GraphInvalidInputError} With code `NEGATIVE_WEIGHT` for a negative cost, `INVALID_WEIGHT` for a cost
 * that is not a number or is `NaN`, `INVALID_VERTEX` when a source or the target is outside the graph, or
 * `INVALID_VERTEX_COUNT` or `INVALID_FLAG` when a hand-written `adjacency` misstates its shape.
 *
 * @example
 * ```ts
 * const result = dijkstra(graph, { sources: [0], target: 4 })
 * result.distance[4] // cheapest cost from 0 to 4, or Infinity
 * path(result, 4) // Int32Array [0, …, 4]
 * ```
 */
export function dijkstra(adjacency: Adjacency, options: DijkstraOptions): DijkstraResult {
  const operation = 'dijkstra'
  const { vertexCount, reader } = viewOf(adjacency, operation)
  const target = options.target === undefined ? -1 : assertVertex(options.target, vertexCount, operation)
  const cost = options.cost
  const distance = new Float64Array(vertexCount).fill(Infinity)
  const parent = new Int32Array(vertexCount).fill(-1)
  const settled = new Uint8Array(vertexCount)
  const frontier = minPriorityQueue<number, number>(numberOrder)

  for (const source of options.sources) {
    assertVertex(source, vertexCount, operation)
    if (distance[source] === 0) continue
    distance[source] = 0
    frontier.push(0, source)
  }

  while (frontier.size > 0) {
    const vertex = frontier.pop()
    settled[vertex] = 1
    if (vertex === target) break

    reader.load(vertex)
    const { targets, weights, end } = reader
    const base = distance[vertex]
    for (let index = reader.start; index < end; index += 1) {
      const neighbor = targets[index]
      if (settled[neighbor] === 1) continue
      const weight = weights === undefined ? 1 : weights[index]
      const step = cost === undefined ? weight : cost(vertex, neighbor, weight)
      if (typeof step !== 'number' || Number.isNaN(step)) {
        throw new GraphInvalidInputError(
          'INVALID_WEIGHT',
          `${operation} requires a numeric cost, received ${describe(step)} for edge ${vertex} -> ${neighbor}`,
        )
      }

      if (step < 0) {
        throw new GraphInvalidInputError(
          'NEGATIVE_WEIGHT',
          `${operation} requires non-negative costs, received ${step} for edge ${vertex} -> ${neighbor}`,
        )
      }

      const candidate = base + step
      if (candidate >= distance[neighbor]) continue
      const queued = distance[neighbor] !== Infinity
      distance[neighbor] = candidate
      parent[neighbor] = vertex
      if (queued) frontier.updateKey(candidate, neighbor)
      else frontier.push(candidate, neighbor)
    }
  }

  if (target !== -1) {
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (settled[vertex] === 1) continue
      distance[vertex] = Infinity
      parent[vertex] = -1
    }
  }

  return { distance, parent }
}
