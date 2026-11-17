import { describe, expect, it } from 'vitest'
import { GRAPH_MAX_MATRIX_BYTES, adjacencyMatrixGraph } from 'src'
import { captureError, invalidInput } from './helpers/harness'

describe('adjacencyMatrixGraph', () => {
  it('refuses parallel edges, which one cell per pair cannot hold', () => {
    expect(
      captureError(() =>
        adjacencyMatrixGraph({ vertexCount: 2, directed: true, weighted: false, parallelEdges: true }),
      ),
    ).toEqual(invalidInput('PARALLEL_EDGES_UNSUPPORTED'))
  })

  it('checks its storage against GRAPH_MAX_MATRIX_BYTES before allocating', () => {
    // A weighted matrix takes 8 bytes per cell, so the largest legal side is floor(sqrt(2 ** 28 / 8)). The legal
    // side itself is not built here: it is a 256 MiB allocation, too large for a unit test on every runtime.
    const largestWeighted = Math.floor(Math.sqrt(GRAPH_MAX_MATRIX_BYTES / 8))
    expect(
      captureError(() => adjacencyMatrixGraph({ vertexCount: largestWeighted + 1, directed: true, weighted: true })),
    ).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))

    // An unweighted row is whole 32-bit words; 46,336 vertices fit and 46,368 (one more word per row) do not.
    expect(captureError(() => adjacencyMatrixGraph({ vertexCount: 46_368, directed: true, weighted: false }))).toEqual(
      invalidInput('MAX_CAPACITY_EXCEEDED'),
    )
  })

  it('walks rows whose set bits start and end inside a word and cross word boundaries', () => {
    const edges: Array<[number, number]> = [
      [1, 0],
      [1, 31],
      [1, 32],
      [1, 33],
      [1, 63],
      [1, 64],
      [1, 69],
    ]
    const graph = adjacencyMatrixGraph({ vertexCount: 70, directed: true, weighted: false, edges })

    expect([...graph.neighbors(1)]).toStrictEqual([0, 31, 32, 33, 63, 64, 69])
    expect(graph.hasEdge(1, 31)).toBe(true)
    expect(graph.hasEdge(1, 30)).toBe(false)
    expect(graph.inDegree(69)).toBe(1)
  })

  it('keeps an undirected matrix symmetric', () => {
    const graph = adjacencyMatrixGraph({ vertexCount: 3, directed: false, weighted: true, edges: [[2, 0, -1.5]] })
    expect(graph.hasEdge(0, 2)).toBe(true)
    const seen: Array<[number, number]> = []
    graph.forEachPredecessor(0, (vertex, weight) => seen.push([vertex, weight]))
    expect(seen).toStrictEqual([[2, -1.5]])
  })
})
