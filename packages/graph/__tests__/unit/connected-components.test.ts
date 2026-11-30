import { describe, expect, it } from 'bun:test'
import { compressedSparseRowGraph, connectedComponents, gridAdjacency } from '../../src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe('connectedComponents', () => {
  it.each(factories)('labels components by their smallest vertex on %s', (_, create) => {
    const graph = create({
      vertexCount: 5,
      directed: false,
      weighted: false,
      edges: [
        [0, 1],
        [2, 3],
      ],
    })

    expect(connectedComponents(graph)).toStrictEqual({ count: 3, component: Int32Array.of(0, 0, 1, 1, 2) })
  })

  it('counts the islands of a grid', () => {
    const grid = [
      [1, 1, 0, 0],
      [0, 1, 0, 1],
      [1, 0, 0, 1],
    ]
    const board = gridAdjacency({ rows: 3, columns: 4, open: (cell) => grid[Math.floor(cell / 4)][cell % 4] === 1 })
    const { count, component } = connectedComponents(board)
    const islands = new Set(Array.from(component).filter((_, cell) => grid[Math.floor(cell / 4)][cell % 4] === 1))

    expect(islands.size).toBe(3)
    expect(count).toBe(3 + 6)
  })

  it('rejects a directed graph', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false })

    expect(captureError(() => connectedComponents(graph))).toEqual(invalidInput('UNDIRECTED_GRAPH_REQUIRED'))
  })
})
