import { describe, expect, expectTypeOf, it } from 'bun:test'
import { BINOMIAL_MAX_TRIALS, Probability } from 'knotkit/distribution'
import { binomialTest } from '../../src/binomial-test'
import type { HypothesisTestAlternative } from '../../src/hypothesis-test-result'
import fixtures from '../fixtures/reference-values.json'
import { referencePValueError } from '../support/reference-p-value'

describe('binomialTest', () => {
  it.each(fixtures.binomial)(
    'matches the exact $alternative p-value at $successes of $trials with probability $probability',
    (row) => {
      const result = binomialTest(row.successes, row.trials, {
        successProbability: Probability.make(row.probability),
        alternative: row.alternative as HypothesisTestAlternative,
      })

      expect(referencePValueError(result.pValue, row.pValue)).toBeLessThanOrEqual(1e-10)
    },
  )

  it('matches R’s Mendel example to four places', () => {
    const result = binomialTest(682, 925, { successProbability: Probability.make(0.75) })

    expect(result).toMatchObject({ statistic: 682, method: 'exact', alternative: 'two-sided' })
    expect(result.pValue).toBeCloseTo(0.3825, 4)
    expectTypeOf(result.pValue).toEqualTypeOf<Probability>()
  })

  it('uses a fair null and includes the observed count in either tail', () => {
    expect(binomialTest(1, 3).pValue).toBe<unknown>(1)
    expect(binomialTest(1, 3, { alternative: 'less' }).pValue).toBeCloseTo(0.5, 14)
    expect(binomialTest(1, 3, { alternative: 'greater' }).pValue).toBeCloseTo(0.875, 14)
  })

  it('returns one at the only outcome of zero trials', () => {
    expect(binomialTest(0, 0).pValue).toBe<unknown>(1)
  })

  it('handles impossible observations when the null is a point mass', () => {
    const successProbability = Probability.make(0)

    expect(binomialTest(1, 3, { successProbability }).pValue).toBe<unknown>(0)
    expect(binomialTest(1, 3, { successProbability, alternative: 'less' }).pValue).toBe<unknown>(1)
    expect(binomialTest(1, 3, { successProbability, alternative: 'greater' }).pValue).toBe<unknown>(0)
  })

  it('keeps a tiny one-sided tail', () => {
    const pValue = binomialTest(0, 1000, { alternative: 'less' }).pValue

    expect(Math.abs(Math.log(pValue) + 1000 * Math.LN2)).toBeLessThanOrEqual(1e-12)
  })

  it.each([
    [0.5, 5],
    [0, -1],
    [NaN, 2],
  ])('rejects invalid counts (%s, %s)', (successes, trials) => {
    expect(() => binomialTest(successes, trials)).toThrowError(expect.objectContaining({ code: 'INVALID_COUNT' }))
  })

  it('rejects successes above trials', () => {
    expect(() => binomialTest(3, 2)).toThrowError(expect.objectContaining({ code: 'SUCCESSES_EXCEED_TRIALS' }))
  })

  it('reports the distribution’s trial limit', () => {
    expect(() => binomialTest(0, BINOMIAL_MAX_TRIALS + 1)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/distribution', code: 'INVALID_PARAMETER' }),
    )
  })
})
