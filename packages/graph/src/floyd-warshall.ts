import type { Graph } from './graph'
import { allocate, assertMatrixBytes, matrixBytes } from './internal/validation'

/**
 * Every pairwise shortest distance, or a vertex on a negative cycle that makes
 * shortest distances undefined. Exactly one of the two answers holds, and
 * `negativeCycle` says which.
 */
export type FloydWarshallResult =
  | {
      readonly negativeCycle: false
      /** Row-major `n × n`: `distance[from * n + to]` is the least total weight, or `Infinity` when unreachable. */
      readonly distance: Float64Array
    }
  | {
      readonly negativeCycle: true
      /** A vertex that lies on a cycle of negative total weight. */
      readonly vertex: number
    }

/**
 * Compute the shortest distance between every pair of vertices with the
 * Floyd-Warshall algorithm. `O(n³)` time and `8n²` bytes.
 *
 * Named for the algorithm because its cost is the caller's to check. Negative
 * weights are allowed. On an undirected graph a negative edge is itself a
 * negative cycle, since it can be walked back and forth. Parallel edges
 * contribute their smallest weight, and an unweighted edge weighs `1`.
 *
 * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED` when `8n²` bytes would pass
 * `GRAPH_MAX_MATRIX_BYTES` or the runtime refuses the allocation.
 *
 * @example
 * ```ts
 * const result = floydWarshall(graph)
 * if (!result.negativeCycle) result.distance[from * graph.vertexCount + to]
 * ```
 */
export function floydWarshall(graph: Graph): FloydWarshallResult {
  const operation = 'floydWarshall'
  const vertexCount = graph.vertexCount
  assertMatrixBytes(matrixBytes(vertexCount, true), operation)
  const distance = allocate(() => new Float64Array(vertexCount * vertexCount).fill(Infinity), operation)
  for (let vertex = 0; vertex < vertexCount; vertex += 1) distance[vertex * vertexCount + vertex] = 0

  const { sources, targets, weights } = graph.edges()
  for (let edge = 0; edge < sources.length; edge += 1) {
    const from = sources[edge]
    const to = targets[edge]
    const weight = weights === undefined ? 1 : weights[edge]
    if (weight < distance[from * vertexCount + to]) distance[from * vertexCount + to] = weight
    if (!graph.directed && weight < distance[to * vertexCount + from]) distance[to * vertexCount + from] = weight
  }

  for (let middle = 0; middle < vertexCount; middle += 1) {
    const middleRow = middle * vertexCount
    for (let from = 0; from < vertexCount; from += 1) {
      const fromRow = from * vertexCount
      const toMiddle = distance[fromRow + middle]
      if (toMiddle === Infinity) continue
      for (let to = 0; to < vertexCount; to += 1) {
        const candidate = toMiddle + distance[middleRow + to]
        if (candidate < distance[fromRow + to]) distance[fromRow + to] = candidate
      }
    }
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (distance[vertex * vertexCount + vertex] < 0) return { negativeCycle: true, vertex }
  }

  return { negativeCycle: false, distance }
}
