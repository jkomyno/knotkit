import { describe, expect, it } from 'bun:test'
import {
  GRAPH_MAX_MATRIX_BYTES,
  adjacencyListGraph,
  compressedSparseRowGraph,
  reaches,
  transitiveClosure,
} from '../../src'
import { captureError, invalidInput } from './helpers/harness'

describe('transitiveClosure', () => {
  it('sets the bit of every vertex a walk reaches, across a word boundary', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 40,
      directed: true,
      weighted: false,
      edges: Array.from({ length: 39 }, (_, vertex) => [vertex, vertex + 1] as const),
    })
    const closure = transitiveClosure(graph)

    expect(closure.rowWords).toBe(2)
    expect(Array.from(closure.rows.subarray(0, 2))).toStrictEqual([0xff_ff_ff_fe, 0xff])
    expect(Array.from(closure.rows.subarray(78, 80))).toStrictEqual([0, 0])
    expect(reaches(closure, 3, 35)).toBe(true)
    expect(reaches(closure, 35, 3)).toBe(false)
  })

  it('reaches a vertex from itself only along a cycle or a self-loop', () => {
    const graph = adjacencyListGraph({
      vertexCount: 4,
      directed: true,
      weighted: false,
      selfLoops: true,
      edges: [
        [0, 1],
        [1, 0],
        [1, 3],
        [2, 2],
      ],
    })
    const closure = transitiveClosure(graph)

    expect([0, 1, 2, 3].map((vertex) => reaches(closure, vertex, vertex))).toStrictEqual([true, true, true, false])
    expect(reaches(closure, 0, 3)).toBe(true)
    expect(reaches(closure, 3, 0)).toBe(false)
    expect(reaches(closure, 0, 2)).toBe(false)
  })

  it('walks an undirected edge back, so a vertex with an edge reaches itself and an isolated one does not', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 3, directed: false, weighted: false, edges: [[0, 1]] })
    const closure = transitiveClosure(graph)

    expect([reaches(closure, 0, 0), reaches(closure, 1, 0), reaches(closure, 2, 2)]).toStrictEqual([true, true, false])
  })

  it('walks a 30,000-vertex path without recursion', () => {
    const vertexCount = 30_000
    const graph = compressedSparseRowGraph({
      vertexCount,
      directed: true,
      weighted: false,
      edges: Array.from({ length: vertexCount - 1 }, (_, vertex) => [vertex, vertex + 1] as const),
    })
    const closure = transitiveClosure(graph)

    expect([reaches(closure, 0, vertexCount - 1), reaches(closure, vertexCount - 1, 0)]).toStrictEqual([true, false])
  })

  it('returns an empty matrix for a graph with no vertices', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 0, directed: true, weighted: false })

    expect(transitiveClosure(graph)).toStrictEqual({ rowWords: 0, rows: new Uint32Array(0) })
  })

  it('refuses a matrix past GRAPH_MAX_MATRIX_BYTES before allocating it', () => {
    const vertexCount = Math.ceil(Math.sqrt(GRAPH_MAX_MATRIX_BYTES * 8)) + 32
    const graph = compressedSparseRowGraph({ vertexCount, directed: true, weighted: false })

    expect(captureError(() => transitiveClosure(graph))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
  })
})

describe('reaches', () => {
  it('rejects a vertex outside the closure', () => {
    const closure = transitiveClosure(compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false }))

    expect(captureError(() => reaches(closure, 2, 0))).toEqual(invalidInput('INVALID_VERTEX'))
    expect(captureError(() => reaches(closure, 0, -1))).toEqual(invalidInput('INVALID_VERTEX'))
  })
})
