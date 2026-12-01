import { nextCombination } from 'knotkit/combinatorics'

/** Every pair of four items: nextCombination rewrites one array in place, and the loop copies each pair it keeps. */
export default function example(): number[][] {
  const pair = [0, 1]
  const pairs: number[][] = []

  do {
    pairs.push([...pair])
  } while (nextCombination(pair, 4))

  return pairs
}
