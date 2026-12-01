import { nextTuple } from 'knotkit/combinatorics'

/** Every size and color of a shirt: one digit per option list, the last turning fastest. */
export default function example(): string[] {
  const sizes = ['S', 'M']
  const colors = ['red', 'blue', 'green']
  const choice = [0, 0]
  const shirts: string[] = []

  do {
    shirts.push(`${sizes[choice[0]]} ${colors[choice[1]]}`)
  } while (nextTuple(choice, [sizes.length, colors.length]))

  return shirts
}
