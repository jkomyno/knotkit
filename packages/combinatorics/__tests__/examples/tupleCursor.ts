import { tupleCursor } from 'knotkit/combinatorics'

/** Every size and color of a shirt, the color turning fastest. */
export default function example(): string[] {
  const sizes = ['S', 'M']
  const colors = ['red', 'blue', 'green']
  const shirts = tupleCursor([sizes.length, colors.length])
  const visited: string[] = []

  do {
    visited.push(`${sizes[shirts.current[0]]} ${colors[shirts.current[1]]}`)
  } while (shirts.step())

  return visited
}
