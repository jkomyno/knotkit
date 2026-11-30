import { describe, expect, it } from 'bun:test'
import { GRAPH_MAX_MATRIX_BYTES, adjacencyMatrixGraph } from '../../src'
import { captureError, invalidInput } from './helpers/harness'

const FIRST_OVERSIZED_UNWEIGHTED_SIDE = 46_368

describe('adjacencyMatrixGraph', () => {
  it('refuses parallel edges, which one cell per pair cannot hold', () => {
    expect(
      captureError(() =>
        adjacencyMatrixGraph({ vertexCount: 2, directed: true, weighted: false, parallelEdges: true }),
      ),
    ).toEqual(invalidInput('PARALLEL_EDGES_UNSUPPORTED'))
  })

  it('checks its storage against GRAPH_MAX_MATRIX_BYTES before allocating', () => {
    const largestWeighted = Math.floor(Math.sqrt(GRAPH_MAX_MATRIX_BYTES / 8))

    expect(
      captureError(() => adjacencyMatrixGraph({ vertexCount: largestWeighted + 1, directed: true, weighted: true })),
    ).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))

    expect(
      captureError(() =>
        adjacencyMatrixGraph({ vertexCount: FIRST_OVERSIZED_UNWEIGHTED_SIDE, directed: true, weighted: false }),
      ),
    ).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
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
})
