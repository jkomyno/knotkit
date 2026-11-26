import type { Adjacency } from './graph'
import { viewOf } from './internal/storage'
import { assertVertex } from './internal/validation'

/** Where a breadth-first search starts, and the vertex at which it may stop early. */
export interface BreadthFirstSearchOptions {
  /** Start vertices, all at distance `0`. A repeated source is ignored after its first appearance. */
  readonly sources: Iterable<number>
  /** Stop as soon as this vertex is reached. Vertices not yet reached then read as unreached. */
  readonly target?: number
}

/** A breadth-first search's answer, as arrays indexed by vertex. */
export interface BreadthFirstSearchResult {
  /** Hops from the nearest source, or `-1` when unreached. */
  readonly distance: Int32Array
  /** The vertex each one was reached from, or `-1` for a source and for an unreached vertex. */
  readonly parent: Int32Array
  /** Every reached vertex, in the order the search reached it. */
  readonly visitOrder: Int32Array
}

/**
 * Find the fewest-hops distance from the nearest of `sources` to every vertex.
 * `O(n)` extra memory, and `O(n)` time plus one row walk per reached vertex:
 * `O(n + m)` on `compressed-sparse-row` and `adjacency-list`, but
 * `O(n² / 32 + m)` on an unweighted `adjacency-matrix` and `O(n²)` on a
 * weighted one, whose rows cost `O(n / 32 + d)` and `O(n)` whatever their
 * degree.
 *
 * Several sources make it a multi-source search, which is the "rotting
 * oranges" and "walls and gates" shape. Neighbors are visited in ascending id,
 * so the parents are the same on every layout.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when a source, the target, or a reported neighbor is
 * outside the graph; `INVALID_WEIGHT` when a hand-written `adjacency` reports a weight that is not a finite number;
 * `INVALID_VERTEX_COUNT` or `INVALID_FLAG` when it misstates its shape; or `MODIFIED_DURING_ITERATION` when
 * iterating `sources` changed the adjacency list being searched.
 *
 * @example
 * ```ts
 * const { distance } = breadthFirstSearch(graph, { sources: [0] })
 * distance[3] // hops from vertex 0 to vertex 3, or -1
 * ```
 */
export function breadthFirstSearch(adjacency: Adjacency, options: BreadthFirstSearchOptions): BreadthFirstSearchResult {
  const operation = 'breadthFirstSearch'
  const { vertexCount, reader } = viewOf(adjacency, operation)
  const target = options.target === undefined ? -1 : assertVertex(options.target, vertexCount, operation)
  const distance = new Int32Array(vertexCount).fill(-1)
  const parent = new Int32Array(vertexCount).fill(-1)
  const queue = new Int32Array(vertexCount)

  let tail = 0

  for (const source of options.sources) {
    assertVertex(source, vertexCount, operation)

    if (distance[source] !== -1) {
      continue
    }

    distance[source] = 0
    queue[tail] = source
    tail += 1
  }

  let head = 0
  let reached = target !== -1 && distance[target] !== -1
  const { ranges } = reader

  if (ranges !== undefined && head < tail && !reached) {
    // Rows at fixed ranges: the same walk without a cursor call per vertex. Iterating
    // `sources` ran caller code, so one load checks the graph has not changed since
    // the cursor was taken; the walk below runs none.
    reader.load(queue[head])
    const { starts, ends } = ranges
    const { targets } = reader

    while (head < tail && !reached) {
      const vertex = queue[head]

      head += 1
      const next = distance[vertex] + 1

      for (let index: number = starts[vertex], end: number = ends[vertex]; index < end; index += 1) {
        const neighbor = targets[index]

        if (distance[neighbor] !== -1) {
          continue
        }

        distance[neighbor] = next
        parent[neighbor] = vertex
        queue[tail] = neighbor
        tail += 1

        if (neighbor === target) {
          reached = true
          break
        }
      }
    }
  }

  while (head < tail && !reached) {
    const vertex = queue[head]

    head += 1
    reader.load(vertex)
    const { targets, end } = reader
    const next = distance[vertex] + 1

    for (let index = reader.start; index < end; index += 1) {
      const neighbor = targets[index]

      if (distance[neighbor] !== -1) {
        continue
      }

      distance[neighbor] = next
      parent[neighbor] = vertex
      queue[tail] = neighbor
      tail += 1

      if (neighbor === target) {
        reached = true
        break
      }
    }
  }

  return { distance, parent, visitOrder: tail === vertexCount ? queue : queue.slice(0, tail) }
}
