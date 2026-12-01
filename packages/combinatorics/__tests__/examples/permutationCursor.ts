import { permutationCursor } from 'knotkit/combinatorics'

/** The cursor sorts a copy first, so it visits every distinct ordering of the digits, starting from the smallest. */
export default function example(): string[] {
  const orderings = permutationCursor([2, 1, 1])
  const visited: string[] = []

  do {
    visited.push(orderings.current.join(''))
  } while (orderings.step())

  return visited
}
