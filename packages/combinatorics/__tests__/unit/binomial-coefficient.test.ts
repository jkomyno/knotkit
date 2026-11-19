import { COMBINATORICS_MAX_COUNT, binomialCoefficient, logBinomialCoefficient } from 'src'
import fixtures from '../fixtures/reference-values.json'
import { assertRelative } from '../support/accuracy'

describe('binomialCoefficient', () => {
  it.each(fixtures.rows)('matches all exact choices at $n', ({ n, binomial }) => {
    expect(Array.from({ length: n + 1 }, (_, k) => binomialCoefficient(n, k))).toEqual(binomial.map(BigInt))
  })

  it('returns zero when choosing more than the available items', () => {
    expect(binomialCoefficient(0, 1)).toBe(0n)
    expect(binomialCoefficient(4, 5)).toBe(0n)
  })
})

describe('logBinomialCoefficient', () => {
  it('keeps the logarithm of one choice from a quadrillion accurate (AE2)', () => {
    assertRelative(logBinomialCoefficient(1e15, 1), 34.538776394910684, 1e-14)
  })

  it.each(fixtures.rows)('matches all logarithmic choices at $n', ({ n, logBinomial }) => {
    for (let k = 0; k <= n; k += 1) {
      assertRelative(logBinomialCoefficient(n, k), Number(logBinomial[k]))
    }
  })

  it.each(fixtures.binomialLogs)('matches the high-precision reference at ($n, $k)', ({ n, k, log }) => {
    const tolerance = n <= COMBINATORICS_MAX_COUNT ? 1e-15 : 1e-14
    assertRelative(logBinomialCoefficient(n, k), Number(log), tolerance)
    assertRelative(logBinomialCoefficient(n, n - k), Number(log), tolerance)
  })

  it('returns negative infinity when choosing more than the available items', () => {
    expect(logBinomialCoefficient(4, 5)).toBe(Number.NEGATIVE_INFINITY)
  })
})
