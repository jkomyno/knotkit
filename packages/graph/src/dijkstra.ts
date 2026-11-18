import { minPriorityQueue, numberOrder } from '@knotkit/heap'

import type { Adjacency } from './graph'
import { viewOf } from './internal/storage'
import { assertCost, assertVertex } from './internal/validation'

/** Where a shortest-path search starts, where it may stop, and what an edge costs. */
export interface DijkstraOptions {
  /** Start vertices, all at distance `0`. */
  readonly sources: Iterable<number>
  /** Stop once this vertex's distance is final. Only vertices settled by then hold a distance. */
  readonly target?: number
  /**
   * The cost of walking one edge, in place of its stored weight. Called with
   * the edge's endpoints and stored weight (`1` when unweighted), once for
   * every edge out of each settled vertex. Must return a non-negative number;
   * `Infinity` means the edge is never taken. It must not change the graph.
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
 * `O(n)` extra memory, and `O((n + m) log n)` time plus one row walk per
 * settled vertex, which is within that bound on `compressed-sparse-row` and
 * `adjacency-list` and adds `O(n² / 32)` on an unweighted `adjacency-matrix`
 * and `O(n²)` on a weighted one.
 *
 * Named for the algorithm because it carries a precondition the caller must
 * check: every cost is non-negative. Every edge out of a settled vertex is
 * priced and checked, including one into a vertex already settled, so a stored
 * negative weight or a negative `cost` fails when the search first walks that
 * edge rather than yielding a wrong distance.
 *
 * Distances are float64 sums. They are exact while every path's total cost
 * stays at most `Number.MAX_VALUE`; a total past it rounds to `Infinity` and
 * reads as unreached, as an explicitly infinite `cost` does on purpose.
 *
 * @throws {GraphInvalidInputError} With code `NEGATIVE_WEIGHT` for a negative cost, `INVALID_WEIGHT` for a cost
 * that is not a number or is `NaN` or a hand-written `adjacency` weight that is not a finite number,
 * `INVALID_VERTEX` when a source, the target, or a reported neighbor is outside the graph,
 * `INVALID_VERTEX_COUNT` or `INVALID_FLAG` when a hand-written `adjacency` misstates its shape, or
 * `MODIFIED_DURING_ITERATION` when a `cost` callback changes the adjacency list being searched.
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
    if (distance[source] === 0) {
      continue
    }
    distance[source] = 0
    frontier.push(0, source)
  }

  while (frontier.size > 0) {
    const vertex = frontier.pop()
    settled[vertex] = 1
    if (vertex === target) {
      break
    }

    reader.load(vertex)
    const { targets, weights, end } = reader
    const base = distance[vertex]
    for (let index = reader.start; index < end; index += 1) {
      const neighbor = targets[index]
      const weight = weights === undefined ? 1 : weights[index]
      let raw: unknown = weight
      if (cost !== undefined) {
        raw = cost(vertex, neighbor, weight)
        // The callback may have changed the graph; the row this loop holds is stale from here on.
        reader.check?.()
      }

      // Checked before the settled test: a negative edge into a settled vertex is still a negative edge.
      const step = assertCost(raw, vertex, neighbor, operation)
      if (settled[neighbor] === 1) {
        continue
      }
      const candidate = base + step
      if (candidate >= distance[neighbor]) {
        continue
      }
      const queued = distance[neighbor] !== Infinity
      distance[neighbor] = candidate
      parent[neighbor] = vertex
      if (queued) {
        frontier.updateKey(candidate, neighbor)
      } else {
        frontier.push(candidate, neighbor)
      }
    }
  }

  if (target !== -1) {
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (settled[vertex] === 1) {
        continue
      }
      distance[vertex] = Infinity
      parent[vertex] = -1
    }
  }

  return { distance, parent }
}
