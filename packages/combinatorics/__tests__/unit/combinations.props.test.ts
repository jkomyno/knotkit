import { expect, it } from 'bun:test'
import fc from 'fast-check'
import { binomialCoefficient, combinations, nextCombination } from '../../src'

const options = { seed: 4410, numRuns: 64 }

it('yields the sequence nextCombination steps through, once per combination', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 14 }), fc.integer({ min: 0, max: 16 }), (n, k) => {
      const yielded = [...combinations(n, k)]

      expect(BigInt(yielded.length)).toBe(binomialCoefficient(n, k))

      if (k <= n) {
        const indices = Array.from({ length: k }, (_, index) => index)

        for (const combination of yielded) {
          expect(combination).toEqual(indices)
          nextCombination(indices, n)
        }
      }
    }),
    options,
  )
})
