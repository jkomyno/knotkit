import { expect, it } from 'bun:test'
import fc from 'fast-check'
import { binomialCoefficient, nextCombination } from '../../src'

const options = { seed: 7213, numRuns: 64 }

function recursiveCombinations(n: number, k: number, start = 0): number[][] {
  if (k === 0) {
    return [[]]
  }

  const combinations: number[][] = []

  for (let first = start; first <= n - k; first += 1) {
    for (const tail of recursiveCombinations(n, k - 1, first + 1)) {
      combinations.push([first, ...tail])
    }
  }

  return combinations
}

const sizes = fc.integer({ min: 0, max: 12 }).chain((n) => fc.tuple(fc.constant(n), fc.integer({ min: 0, max: n })))

it('agrees with an independent recursive enumeration', () => {
  fc.assert(
    fc.property(sizes, ([n, k]) => {
      const indices = Array.from({ length: k }, (_, index) => index)
      const visited: number[][] = []

      do {
        visited.push([...indices])
      } while (nextCombination(indices, n))

      expect(visited).toEqual(recursiveCombinations(n, k))
      expect(BigInt(visited.length)).toBe(binomialCoefficient(n, k))
      expect(indices).toEqual(visited[0])
    }),
    options,
  )
})

it('moves any combination to the next one in the enumeration, or wraps to the first', () => {
  fc.assert(
    fc.property(
      sizes.chain(([n, k]) => fc.tuple(fc.constant(n), fc.constant(k), fc.nat())),
      ([n, k, pick]) => {
        const order = recursiveCombinations(n, k)
        const position = pick % order.length
        const indices = [...order[position]]
        const wraps = position === order.length - 1

        expect(nextCombination(indices, n)).toBe(!wraps)
        expect(indices).toEqual(order[wraps ? 0 : position + 1])
      },
    ),
    options,
  )
})
