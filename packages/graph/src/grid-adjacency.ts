import { GraphInvalidInputError } from './errors'
import { type Adjacency, GRAPH_MAX_VERTEX_COUNT } from './graph'
import { assertVertex, describe } from './internal/validation'

/** The board a {@link gridAdjacency} walks, and which moves it allows. */
export interface GridAdjacencyOptions {
  /** Number of rows, a positive integer. */
  readonly rows: number
  /** Number of columns, a positive integer. */
  readonly columns: number
  /** `4` for orthogonal moves (the default), `8` to add the diagonals. */
  readonly connectivity?: 4 | 8
  /** Whether a cell can be entered or left at all. A closed cell has no edges, and the grid stays undirected. */
  readonly open?: (cell: number) => boolean
  /**
   * Whether the single move from `from` to `to` is allowed. Setting it makes
   * the grid directed, because a move allowed one way may be refused the other.
   */
  readonly passable?: (from: number, to: number) => boolean
}

/** An {@link Adjacency} over a `rows × columns` board, where cell `(row, column)` is vertex `row * columns + column`. */
export interface GridAdjacency extends Adjacency {
  readonly rows: number
  readonly columns: number
  /**
   * The vertex of the cell at `(row, column)`.
   *
   * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when the position is off the board.
   */
  readonly cell: (row: number, column: number) => number
}

/** Row and column offsets of the moves, in ascending order of the cell they reach. */
const ORTHOGONAL = [
  [-1, 0],
  [0, -1],
  [0, 1],
  [1, 0],
] as const
const ALL_EIGHT = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
] as const

/**
 * Treat a board of cells as a graph without storing it: each cell is a vertex,
 * and each move to a neighboring cell is an edge of weight `1`.
 *
 * Every algorithm accepts the result, so counting islands is
 * `connectedComponents(gridAdjacency({ rows, columns, open }))` and the fewest
 * moves through a maze is one `breadthFirstSearch`. Moves are visited in
 * ascending cell order. Memory is `O(1)`; a walk over one cell is `O(1)` plus
 * the callbacks.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_GRID` when `rows` or `columns` is not a positive integer,
 * when the board would hold more than `GRAPH_MAX_VERTEX_COUNT` cells, or when `connectivity` is not `4` or `8`.
 *
 * @example
 * ```ts
 * const grid = [[1, 1, 0], [0, 1, 0], [1, 0, 1]]
 * const board = gridAdjacency({ rows: 3, columns: 3, open: (cell) => grid[Math.floor(cell / 3)][cell % 3] === 1 })
 * board.cell(1, 1) // 4
 * ```
 */
export function gridAdjacency(options: GridAdjacencyOptions): GridAdjacency {
  const operation = 'gridAdjacency'
  const rows = assertDimension(options.rows, 'rows', operation)
  const columns = assertDimension(options.columns, 'columns', operation)
  const connectivity = options.connectivity ?? 4
  if (connectivity !== 4 && connectivity !== 8) {
    throw new GraphInvalidInputError(
      'INVALID_GRID',
      `${operation} requires connectivity 4 or 8, received ${describe(connectivity)}`,
    )
  }

  const vertexCount = rows * columns
  if (vertexCount > GRAPH_MAX_VERTEX_COUNT) {
    throw new GraphInvalidInputError(
      'INVALID_GRID',
      `${operation} holds ${vertexCount} cells, more than GRAPH_MAX_VERTEX_COUNT (${GRAPH_MAX_VERTEX_COUNT})`,
    )
  }

  const moves = connectivity === 4 ? ORTHOGONAL : ALL_EIGHT
  const { open, passable } = options

  return Object.freeze({
    vertexCount,
    directed: passable !== undefined,
    rows,
    columns,
    cell: (row: number, column: number): number => {
      if (
        !Number.isInteger(row) ||
        row < 0 ||
        row >= rows ||
        !Number.isInteger(column) ||
        column < 0 ||
        column >= columns
      ) {
        throw new GraphInvalidInputError(
          'INVALID_VERTEX',
          `cell requires a position on the ${rows} × ${columns} board, received (${describe(row)}, ${describe(column)})`,
        )
      }

      return row * columns + column
    },
    forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void): void => {
      assertVertex(vertex, vertexCount, 'forEachNeighbor')
      if (open !== undefined && !open(vertex)) return
      const row = Math.floor(vertex / columns)
      const column = vertex - row * columns
      for (const [rowStep, columnStep] of moves) {
        const nextRow = row + rowStep
        const nextColumn = column + columnStep
        if (nextRow < 0 || nextRow >= rows || nextColumn < 0 || nextColumn >= columns) continue
        const neighbor = nextRow * columns + nextColumn
        if (open !== undefined && !open(neighbor)) continue
        if (passable !== undefined && !passable(vertex, neighbor)) continue
        visit(neighbor, 1)
      }
    },
  })
}

function assertDimension(value: unknown, name: string, operation: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new GraphInvalidInputError(
      'INVALID_GRID',
      `${operation} requires ${name} to be a positive integer, received ${describe(value)}`,
    )
  }

  return value
}
