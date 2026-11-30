import { describe, expect, it } from 'bun:test'
import { GRAPH_MAX_VERTEX_COUNT, breadthFirstSearch, connectedComponents, gridAdjacency } from '../../src'
import { captureError, invalidInput } from './helpers/harness'

function neighborsOf(board: ReturnType<typeof gridAdjacency>, cell: number): number[] {
  const seen: number[] = []

  board.forEachNeighbor(cell, (neighbor, weight) => {
    expect(weight).toBe(1)
    seen.push(neighbor)
  })
  return seen
}

describe('gridAdjacency', () => {
  it('moves orthogonally by default and diagonally too with connectivity 8, in ascending cell order', () => {
    const four = gridAdjacency({ rows: 3, columns: 3 })
    const eight = gridAdjacency({ rows: 3, columns: 3, connectivity: 8 })

    expect(neighborsOf(four, four.cell(1, 1))).toStrictEqual([1, 3, 5, 7])
    expect(neighborsOf(eight, eight.cell(1, 1))).toStrictEqual([0, 1, 2, 3, 5, 6, 7, 8])
    expect(neighborsOf(four, four.cell(0, 0))).toStrictEqual([1, 3])
    expect(neighborsOf(eight, eight.cell(2, 2))).toStrictEqual([4, 5, 7])
    expect(four.directed).toBe(false)
    expect(four.vertexCount).toBe(9)
  })

  it('removes closed cells entirely', () => {
    const board = gridAdjacency({ rows: 1, columns: 3, open: (cell) => cell !== 1 })

    expect(neighborsOf(board, 0)).toStrictEqual([])
    expect(neighborsOf(board, 1)).toStrictEqual([])
  })

  it('counts islands as the distinct labels of open cells, since each closed cell is a component too', () => {
    const grid = [
      [1, 1, 0],
      [0, 1, 0],
      [1, 0, 1],
    ]
    const open = (cell: number): boolean => grid[Math.floor(cell / 3)][cell % 3] === 1
    const board = gridAdjacency({ rows: 3, columns: 3, open })
    const { count, component } = connectedComponents(board)
    const islands = new Set<number>()

    for (let cell = 0; cell < board.vertexCount; cell += 1) {
      if (open(cell)) {
        islands.add(component[cell])
      }
    }

    expect(islands.size).toBe(3)
    expect(count).toBe(7)
  })

  it('becomes directed when passable refuses a move one way only', () => {
    const board = gridAdjacency({ rows: 1, columns: 3, passable: (from, to) => to > from })

    expect(board.directed).toBe(true)
    expect(neighborsOf(board, 1)).toStrictEqual([2])
    expect(breadthFirstSearch(board, { sources: [2] }).distance).toStrictEqual(Int32Array.of(-1, -1, 0))
  })

  it('rejects bad dimensions and connectivity', () => {
    for (const rows of [0, -1, 1.5, Number.NaN]) {
      expect(captureError(() => gridAdjacency({ rows, columns: 2 }))).toEqual(invalidInput('INVALID_GRID'))
    }

    expect(captureError(() => gridAdjacency({ rows: 2, columns: 2, connectivity: 6 as 4 }))).toEqual(
      invalidInput('INVALID_GRID'),
    )
    expect(captureError(() => gridAdjacency({ rows: GRAPH_MAX_VERTEX_COUNT, columns: 2 }))).toEqual(
      invalidInput('INVALID_GRID'),
    )
  })

  it('rejects a cell off the board', () => {
    const board = gridAdjacency({ rows: 2, columns: 2 })

    expect(captureError(() => board.cell(2, 0))).toEqual(invalidInput('INVALID_VERTEX'))
    expect(captureError(() => board.forEachNeighbor(4, () => {}))).toEqual(invalidInput('INVALID_VERTEX'))
  })
})
