import { describe, expect, it } from 'vitest'
import { adjacencyListGraph, breadthFirstSearch, compressedSparseRowGraph, gridAdjacency } from 'src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe('breadthFirstSearch', () => {
  it.each(factories)('finds hop distances, parents, and the visit order on %s', (_, create) => {
    const graph = create({
      vertexCount: 5,
      directed: true,
      weighted: false,
      edges: [
        [0, 2],
        [0, 1],
        [1, 3],
        [2, 3],
      ],
    })
    const result = breadthFirstSearch(graph, { sources: [0] })

    expect(result.distance).toStrictEqual(Int32Array.of(0, 1, 1, 2, -1))
    expect(result.parent).toStrictEqual(Int32Array.of(-1, 0, 0, 1, -1))
    expect(result.visitOrder).toStrictEqual(Int32Array.of(0, 1, 2, 3))
  })

  it('spreads from every source at once, and ignores a repeated source', () => {
    const grid = [
      [2, 1, 1],
      [1, 1, 0],
      [0, 1, 1],
    ]
    const board = gridAdjacency({ rows: 3, columns: 3, open: (cell) => grid[Math.floor(cell / 3)][cell % 3] !== 0 })
    const single = breadthFirstSearch(board, { sources: [board.cell(0, 0), board.cell(0, 0)] })
    expect(Math.max(...single.distance)).toBe(4)
    expect(new Set(single.visitOrder).size).toBe(single.visitOrder.length)

    const twoSources = breadthFirstSearch(board, { sources: [board.cell(0, 0), board.cell(2, 2)] })
    // Cell (2, 1) is three moves from (0, 0) but one from (2, 2).
    expect(twoSources.distance[board.cell(2, 1)]).toBe(1)
    expect(twoSources.distance[board.cell(2, 0)]).toBe(-1)
  })

  it('stops once the target is reached', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 4,
      directed: false,
      weighted: false,
      edges: [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    })
    const result = breadthFirstSearch(graph, { sources: [0], target: 1 })

    expect(result.distance).toStrictEqual(Int32Array.of(0, 1, -1, -1))
    expect(result.visitOrder).toStrictEqual(Int32Array.of(0, 1))
    expect(breadthFirstSearch(graph, { sources: [2], target: 2 }).visitOrder).toStrictEqual(Int32Array.of(2))
  })

  it('reaches nothing from no sources, and handles an empty graph', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1]] })
    expect(breadthFirstSearch(graph, { sources: [] }).distance).toStrictEqual(Int32Array.of(-1, -1))

    const empty = compressedSparseRowGraph({ vertexCount: 0, directed: true, weighted: false })
    expect(breadthFirstSearch(empty, { sources: [] }).visitOrder).toStrictEqual(new Int32Array(0))
  })

  it('rejects a source or target outside the graph', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false })
    expect(captureError(() => breadthFirstSearch(graph, { sources: [2] }))).toEqual(invalidInput('INVALID_VERTEX'))
    expect(captureError(() => breadthFirstSearch(graph, { sources: [0], target: -1 }))).toEqual(
      invalidInput('INVALID_VERTEX'),
    )
  })

  it('fails a search whose sources iterable mutates the adjacency list it walks', () => {
    const graph = adjacencyListGraph({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 1],
        [1, 2],
      ],
    })
    function* sources(): Generator<number> {
      yield 0
      graph.addEdge(0, 2)
    }

    expect(captureError(() => breadthFirstSearch(graph, { sources: sources() }))).toEqual(
      invalidInput('MODIFIED_DURING_ITERATION'),
    )
    expect(breadthFirstSearch(graph, { sources: [0] }).distance).toStrictEqual(Int32Array.of(0, 1, 1))
  })

  it('rejects a neighbor outside the graph from a hand-written adjacency', () => {
    const adjacency = {
      vertexCount: 2,
      directed: true,
      forEachNeighbor: (_: number, visit: (n: number, w: number) => void) => visit(5, 1),
    }
    expect(captureError(() => breadthFirstSearch(adjacency, { sources: [0] }))).toEqual(invalidInput('INVALID_VERTEX'))
  })
})
