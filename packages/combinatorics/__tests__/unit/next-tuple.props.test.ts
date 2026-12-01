import { expect, it } from 'bun:test'
import fc from 'fast-check'
import { nextTuple } from '../../src'

const options = { seed: 3307, numRuns: 64 }

function cartesianProduct(radices: readonly number[]): number[][] {
  return radices.reduce<number[][]>(
    (prefixes, radix) => prefixes.flatMap((prefix) => Array.from({ length: radix }, (_, digit) => [...prefix, digit])),
    [[]],
  )
}

const radixLists = fc.array(fc.integer({ min: 1, max: 4 }), { maxLength: 5 })

it('agrees with an independent Cartesian product', () => {
  fc.assert(
    fc.property(radixLists, (radices) => {
      const digits = radices.map(() => 0)
      const visited: number[][] = []

      do {
        visited.push([...digits])
      } while (nextTuple(digits, radices))

      expect(visited).toEqual(cartesianProduct(radices))
      expect(digits).toEqual(visited[0])
    }),
    options,
  )
})

it('moves any tuple to the next one in the product, or wraps to the first', () => {
  fc.assert(
    fc.property(radixLists, fc.nat(), (radices, pick) => {
      const order = cartesianProduct(radices)
      const position = pick % order.length
      const digits = [...order[position]]
      const wraps = position === order.length - 1

      expect(nextTuple(digits, radices)).toBe(!wraps)
      expect(digits).toEqual(order[wraps ? 0 : position + 1])
    }),
    options,
  )
})
