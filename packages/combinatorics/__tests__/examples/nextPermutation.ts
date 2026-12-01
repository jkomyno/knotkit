import { nextPermutation } from 'knotkit/combinatorics'

/** Every distinct ordering of a multiset: the repeated 1 is never swapped with itself. */
export default function example(): string[] {
  const digits = [1, 1, 2]
  const orderings: string[] = []

  do {
    orderings.push(digits.join(''))
  } while (nextPermutation(digits))

  return orderings
}
