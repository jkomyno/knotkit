import { combinationCursor } from 'knotkit/combinatorics'

/** Every pair of four items from one cursor: its arguments are checked once, not on every step. */
export default function example(): string[] {
  const pairs = combinationCursor(4, 2)
  const visited: string[] = []

  do {
    visited.push(pairs.current.join(''))
  } while (pairs.step())

  return visited
}
