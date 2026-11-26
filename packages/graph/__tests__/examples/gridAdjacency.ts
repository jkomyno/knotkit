import { breadthFirstSearch, gridAdjacency } from 'knotkit/graph'

/**
 * A board searched without storing edges. Closing the left and middle cells of
 * the middle row turns a two-step walk down the left column into a six-step detour.
 */
export default function example(): { target: number; steps: number } {
  const board = gridAdjacency({ rows: 3, columns: 3, open: (cell) => cell !== 3 && cell !== 4 })
  const target = board.cell(2, 0)
  const { distance } = breadthFirstSearch(board, { sources: [board.cell(0, 0)] })

  return { target, steps: distance[target] }
}
