import type { Adjacency } from './graph'
import {
  assertConnectivity,
  assertGridCells,
  assertGridDimension,
  assertVertex,
  failCell,
  isVertex,
} from './internal/validation'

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
const ORTHOGONAL_ROW_STEPS = Int8Array.of(-1, 0, 0, 1)
const ORTHOGONAL_COLUMN_STEPS = Int8Array.of(0, -1, 1, 0)
const ALL_EIGHT_ROW_STEPS = Int8Array.of(-1, -1, -1, 0, 0, 1, 1, 1)
const ALL_EIGHT_COLUMN_STEPS = Int8Array.of(-1, 0, 1, -1, 1, -1, 0, 1)

/**
 * Treat a board of cells as a graph without storing it: each cell is a vertex,
 * and each move to a neighboring cell is an edge of weight `1`.
 *
 * Every algorithm that takes an `Adjacency` accepts the result, which is all
 * but `floydWarshall`: the fewest moves through a maze is one
 * `breadthFirstSearch`, and the islands are `connectedComponents`. A closed
 * cell is still a vertex, an isolated one with a component of its own, so
 * count islands as the distinct labels of the open cells, as in the example.
 * Moves are visited in ascending cell order. Memory is `O(1)`; a walk over one cell is `O(1)` plus
 * the callbacks.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_GRID` when `rows` or `columns` is not a positive integer,
 * when the board would hold more than `GRAPH_MAX_VERTEX_COUNT` cells, or when `connectivity` is not `4` or `8`.
 *
 * @example
 * ```ts
 * const grid = [[1, 1, 0], [0, 1, 0], [1, 0, 1]]
 * const open = (cell: number) => grid[Math.floor(cell / 3)][cell % 3] === 1
 * const board = gridAdjacency({ rows: 3, columns: 3, open })
 * board.cell(1, 1) // 4
 *
 * const { component } = connectedComponents(board)
 * const islands = new Set<number>()
 * for (let cell = 0; cell < board.vertexCount; cell += 1) if (open(cell)) islands.add(component[cell])
 * islands.size // 3; connectedComponents(board).count is 7, one per water cell as well
 * ```
 */
export function gridAdjacency(options: GridAdjacencyOptions): GridAdjacency {
  const operation = 'gridAdjacency'
  const rows = assertGridDimension(options.rows, 'rows', operation)
  const columns = assertGridDimension(options.columns, 'columns', operation)
  const connectivity = assertConnectivity(options.connectivity ?? 4, operation)
  const vertexCount = assertGridCells(rows * columns, operation)
  const rowSteps = connectivity === 4 ? ORTHOGONAL_ROW_STEPS : ALL_EIGHT_ROW_STEPS
  const columnSteps = connectivity === 4 ? ORTHOGONAL_COLUMN_STEPS : ALL_EIGHT_COLUMN_STEPS
  const { open, passable } = options

  return Object.freeze({
    vertexCount,
    directed: passable !== undefined,
    rows,
    columns,
    cell: (row: number, column: number): number => {
      if (!isVertex(row, rows) || !isVertex(column, columns)) {
        failCell(row, column, rows, columns)
      }

      return row * columns + column
    },
    forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void): void => {
      assertVertex(vertex, vertexCount, 'forEachNeighbor')

      if (open !== undefined && !open(vertex)) {
        return
      }

      const row = Math.floor(vertex / columns)
      const column = vertex - row * columns

      for (let move = 0; move < rowSteps.length; move += 1) {
        const nextRow = row + rowSteps[move]
        const nextColumn = column + columnSteps[move]

        if (nextRow < 0 || nextRow >= rows || nextColumn < 0 || nextColumn >= columns) {
          continue
        }

        const neighbor = nextRow * columns + nextColumn

        if (open !== undefined && !open(neighbor)) {
          continue
        }

        if (passable !== undefined && !passable(vertex, neighbor)) {
          continue
        }

        visit(neighbor, 1)
      }
    },
  })
}
