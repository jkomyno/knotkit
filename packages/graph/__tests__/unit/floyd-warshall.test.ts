import { describe, expect, it } from 'vitest'
import { GRAPH_MAX_MATRIX_BYTES, adjacencyMatrixGraph, compressedSparseRowGraph, floydWarshall } from 'src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe('floydWarshall', () => {
  it('finds every pairwise distance with a negative edge', () => {
    const graph = adjacencyMatrixGraph({
      vertexCount: 3,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 4],
        [1, 2, -2],
        [0, 2, 5],
      ],
    })
    // Row-major 3 × 3: 0 reaches 2 more cheaply through 1, and nothing leads back to 0.
    expect(floydWarshall(graph)).toStrictEqual({
      negativeCycle: false,
      distance: Float64Array.of(0, 4, 2, Infinity, 0, -2, Infinity, Infinity, 0),
    })
  })

  it('reports a vertex on a negative cycle', () => {
    const graph = adjacencyMatrixGraph({
      vertexCount: 3,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 4],
        [1, 2, -2],
        [0, 2, 5],
        [2, 0, -3],
      ],
    })
    expect(floydWarshall(graph)).toStrictEqual({ negativeCycle: true, vertex: 0 })
  })

  it.each(factories)(
    'reports a vertex on the negative cycle, not one a zero-weight edge attaches, on %s',
    (_, create) => {
      // 0 <-> 1 weighs nothing, so 0 sits on a negative closed walk; the only negative cycle is 1 -> 2 -> 1.
      const graph = create({
        vertexCount: 3,
        directed: true,
        weighted: true,
        edges: [
          [0, 1, 0],
          [1, 0, 0],
          [1, 2, 0],
          [2, 1, -1],
        ],
      })
      const result = floydWarshall(graph)
      expect(result.negativeCycle).toBe(true)
      expect([1, 2]).toContain(result.negativeCycle ? result.vertex : -1)
    },
  )

  it('takes the cheapest parallel copy, weighs an unweighted edge 1, and walks undirected edges both ways', () => {
    const multigraph = compressedSparseRowGraph({
      vertexCount: 2,
      directed: false,
      weighted: true,
      parallelEdges: true,
      // The cheapest copy is neither the first nor the last.
      edges: [
        [0, 1, 5],
        [1, 0, 3],
        [0, 1, 7],
      ],
    })
    expect(floydWarshall(multigraph)).toStrictEqual({ negativeCycle: false, distance: Float64Array.of(0, 3, 3, 0) })

    const plain = compressedSparseRowGraph({
      vertexCount: 3,
      directed: false,
      weighted: false,
      edges: [
        [0, 1],
        [1, 2],
      ],
    })
    expect(floydWarshall(plain)).toStrictEqual({
      negativeCycle: false,
      distance: Float64Array.of(0, 1, 2, 1, 0, 1, 2, 1, 0),
    })
  })

  it('refuses a distance matrix past GRAPH_MAX_MATRIX_BYTES before allocating it', () => {
    const vertexCount = Math.floor(Math.sqrt(GRAPH_MAX_MATRIX_BYTES / 8)) + 1
    const graph = compressedSparseRowGraph({ vertexCount, directed: true, weighted: false })
    expect(captureError(() => floydWarshall(graph))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
  })
})
