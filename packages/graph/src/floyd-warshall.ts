import type { Graph } from './graph'
import { type RowReader, viewOf } from './internal/storage'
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
      /** A vertex on a cycle of negative total weight: walking the cycle from it returns to it. */
      readonly vertex: number
    }

/**
 * Compute the shortest distance between every pair of vertices with the
 * Floyd-Warshall algorithm. `O(n³ + R)` time and `8n²` bytes, where `R` is
 * the cost of enumerating every row once: `O(n + m)` on
 * `compressed-sparse-row` and `adjacency-list`, parallel copies included, and
 * `O(n²)` on `adjacency-matrix`.
 *
 * Named for the algorithm because its cost is the caller's to check. It runs
 * on any layout and allocates its own distance matrix, so an all-pairs
 * question does not decide the storage. Negative weights are allowed. On an
 * undirected graph a negative edge is itself a negative cycle, since it can be
 * walked back and forth. Parallel edges contribute their smallest weight, and
 * an unweighted edge weighs `1`. When some cycle is negative, a Bellman-Ford
 * pass over the rows, `O(n · R)` more, finds a vertex on that cycle.
 *
 * Distances are float64 sums. They are exact while the absolute weights along
 * every path sum to at most `Number.MAX_VALUE`; a partial sum past it rounds
 * to `Infinity`, which reads as unreachable.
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
  const { vertexCount, reader } = viewOf(graph, operation)

  assertMatrixBytes(matrixBytes(vertexCount, true), operation)
  const distance = allocate(() => new Float64Array(vertexCount * vertexCount).fill(Infinity), operation)

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    distance[vertex * vertexCount + vertex] = 0
  }

  // Rows hold both directions of an undirected edge, so one pass over them fills both cells.
  for (let from = 0; from < vertexCount; from += 1) {
    reader.load(from)
    const { targets, weights, end } = reader
    const fromRow = from * vertexCount

    for (let index = reader.start; index < end; index += 1) {
      const cell = fromRow + targets[index]
      const weight = weights === undefined ? 1 : weights[index]

      if (weight < distance[cell]) {
        distance[cell] = weight
      }
    }
  }

  for (let middle = 0; middle < vertexCount; middle += 1) {
    const middleRow = middle * vertexCount

    for (let from = 0; from < vertexCount; from += 1) {
      const fromRow = from * vertexCount
      const toMiddle = distance[fromRow + middle]

      if (toMiddle === Infinity) {
        continue
      }

      for (let to = 0; to < vertexCount; to += 1) {
        const candidate = toMiddle + distance[middleRow + to]

        if (candidate < distance[fromRow + to]) {
          distance[fromRow + to] = candidate
        }
      }
    }
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (distance[vertex * vertexCount + vertex] < 0) {
      return { negativeCycle: true, vertex: vertexOnNegativeCycle(reader, vertexCount, vertex) }
    }
  }

  return { negativeCycle: false, distance }
}

/**
 * A vertex on a negative cycle, found by Bellman-Ford from a virtual source
 * with a free edge to every vertex.
 *
 * A negative diagonal entry only proves a negative closed walk through its
 * vertex, which may reach the cycle and come back without lying on it. After
 * `n` rounds a vertex still being relaxed is downstream of a negative cycle,
 * and following its parents `n` times lands on one. `fallback`, the vertex
 * whose diagonal went negative, answers if rounding stops the relaxation
 * first.
 */
function vertexOnNegativeCycle(reader: RowReader, vertexCount: number, fallback: number): number {
  const distance = new Float64Array(vertexCount)
  const parent = new Int32Array(vertexCount).fill(-1)

  let relaxed = -1

  for (let round = 0; round < vertexCount; round += 1) {
    relaxed = -1

    for (let from = 0; from < vertexCount; from += 1) {
      reader.load(from)
      const { targets, weights, end } = reader
      const base = distance[from]

      for (let index = reader.start; index < end; index += 1) {
        const to = targets[index]
        const candidate = base + (weights === undefined ? 1 : weights[index])

        if (candidate < distance[to]) {
          distance[to] = candidate
          parent[to] = from
          relaxed = to
        }
      }
    }

    if (relaxed === -1) {
      return fallback
    }
  }

  let vertex = relaxed

  for (let step = 0; step < vertexCount && vertex !== -1; step += 1) {
    vertex = parent[vertex]
  }

  return vertex === -1 ? fallback : vertex
}
