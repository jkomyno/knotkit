import fc from 'fast-check'
import {
  COMBINATORICS_MAX_COUNT,
  bellNumber,
  binomialCoefficient,
  factorial,
  logBellNumber,
  logBinomialCoefficient,
  logFactorial,
  logStirlingFirstKind,
  logStirlingSecondKind,
  stirlingFirstKind,
  stirlingFirstKindRow,
  stirlingSecondKind,
  stirlingSecondKindRow,
} from 'src'
import { assertRelative } from '../support/accuracy'

const options = { seed: 2098, numRuns: 32 }

it('sums permutations by cycle count to the factorial and partitions by block count to the Bell number', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 200 }), (n) => {
      expect(stirlingFirstKindRow(n).reduce((sum, count) => sum + count, 0n)).toBe(factorial(n))
      expect(stirlingSecondKindRow(n).reduce((sum, count) => sum + count, 0n)).toBe(bellNumber(n))
    }),
    options,
  )
})

it('inverts the second-kind triangle with the signed first-kind triangle', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 30 }), (n) => {
      const first = stirlingFirstKindRow(n)
      const second = Array.from({ length: n + 1 }, (_, k) => stirlingSecondKindRow(k))
      for (let j = 0; j <= n; j += 1) {
        let sum = 0n
        for (let k = j; k <= n; k += 1) {
          const value = first[k] * second[k][j]
          sum += (n - k) % 2 === 0 ? value : -value
        }
        expect(sum).toBe(j === n ? 1n : 0n)
      }
    }),
    options,
  )
})

it('satisfies each Stirling recurrence over the bounded domain', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: COMBINATORICS_MAX_COUNT - 1 }),
      fc.integer({ min: 1, max: 25 }),
      (n, groups) => {
        const k = Math.min(n + 1, groups)
        expect(stirlingFirstKind(n + 1, k)).toBe(stirlingFirstKind(n, k - 1) + BigInt(n) * stirlingFirstKind(n, k))
        expect(stirlingSecondKind(n + 1, k)).toBe(stirlingSecondKind(n, k - 1) + BigInt(k) * stirlingSecondKind(n, k))
      },
    ),
    options,
  )
})

it('agrees with the logarithms of exact counts that fit in a double', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 170 }), fc.integer({ min: 0, max: 170 }), (n, k) => {
      assertRelative(logFactorial(n), Math.log(Number(factorial(n))))
      assertRelative(logBinomialCoefficient(n, k), Math.log(Number(binomialCoefficient(n, k))))
      assertRelative(logBellNumber(n), Math.log(Number(bellNumber(n))))
      assertRelative(logStirlingFirstKind(n, k), Math.log(Number(stirlingFirstKind(n, k))))
      assertRelative(logStirlingSecondKind(n, k), Math.log(Number(stirlingSecondKind(n, k))))
    }),
    options,
  )
})
