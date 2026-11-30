import { describe, expect, expectTypeOf, it } from 'bun:test'
import { type DiscreteDistribution, type Probability, uniformDistribution } from 'knotkit/distribution'
import { captureError } from 'knotkit/testing'
import {
  type HypothesisTestAlternative,
  HypothesisTestInvalidInputError,
  kolmogorovSmirnovTest,
  twoSampleKolmogorovSmirnovTest,
} from '../../src'
import fixtures from '../fixtures/reference-values.json'
import { kolmogorovPValueTolerance } from '../support/reference-p-value'

const uniform = uniformDistribution({ lowerBound: 0, upperBound: 1 })

describe('kolmogorovSmirnovTest', () => {
  it.each(fixtures.oneSample)('matches the $method reference for the $alternative alternative at $statistic', (row) => {
    const alternative = row.alternative as HypothesisTestAlternative
    const result = kolmogorovSmirnovTest(row.sample, uniform, { alternative })
    const expected = Number(row.pValue)

    expect(result).toMatchObject({ method: row.method, alternative })
    expect(result.statistic).toBeCloseTo(Number(row.statistic), 15)
    expect(Math.abs(result.pValue - expected)).toBeLessThanOrEqual(
      kolmogorovPValueTolerance(expected, row.method === 'exact'),
    )
  })

  it('treats null options as the two-sided default', () => {
    const sample = [0.25, 0.125]

    expect(kolmogorovSmirnovTest(sample, uniform, null as never)).toEqual(kolmogorovSmirnovTest(sample, uniform))
    expect(twoSampleKolmogorovSmirnovTest(sample, [0.5], null as never)).toEqual(
      twoSampleKolmogorovSmirnovTest(sample, [0.5]),
    )
  })

  it('computes the exact two-sided tail and leaves the supplied sample in order', () => {
    const sample = new Float64Array([0.25, 0.125])
    const result = kolmogorovSmirnovTest(sample, uniform)

    expect(result).toMatchObject({ statistic: 0.75, method: 'exact', alternative: 'two-sided' })
    expect(result.pValue).toBeCloseTo(0.125, 14)
    expect(Array.from(sample)).toEqual([0.25, 0.125])
    expectTypeOf(result.pValue).toEqualTypeOf<Probability>()
    expectTypeOf<DiscreteDistribution>().not.toMatchTypeOf<Parameters<typeof kolmogorovSmirnovTest>[1]>()
  })

  it.each([
    ['greater', 0.75, 0.0625],
    ['less', 0.125, 0.859375],
  ] as const)('uses the %s cumulative difference', (alternative, statistic, pValue) => {
    const result = kolmogorovSmirnovTest([0.125, 0.25], uniform, { alternative })

    expect(result.statistic).toBe(statistic)
    expect(result.pValue).toBeCloseTo(pValue, 14)
  })

  it.each([
    [[], 'EMPTY_SAMPLE'],
    [[0, NaN], 'NON_FINITE_SAMPLE'],
    [[Infinity], 'NON_FINITE_SAMPLE'],
  ] as const)('rejects sample %j with %s', (sample, code) => {
    const error = captureError(() => kolmogorovSmirnovTest(sample, uniform))

    expect(error).toBeInstanceOf(HypothesisTestInvalidInputError)
    expect(error).toMatchObject({ code })
  })

  it('rejects an unknown alternative', () => {
    const error = captureError(() =>
      kolmogorovSmirnovTest([0.5], uniform, { alternative: 'unknown' as HypothesisTestAlternative }),
    )

    expect(error).toMatchObject({ code: 'INVALID_OPTION' })
  })
})
