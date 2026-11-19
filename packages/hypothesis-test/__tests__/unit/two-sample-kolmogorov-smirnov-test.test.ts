import { captureError } from '@knotkit/testing'
import { type HypothesisTestAlternative, HypothesisTestInvalidInputError, twoSampleKolmogorovSmirnovTest } from 'src'
import fixtures from '../fixtures/reference-values.json'

describe('twoSampleKolmogorovSmirnovTest', () => {
  it.each(fixtures.twoSample)('matches the $method reference for the $alternative alternative at $statistic', (row) => {
    const alternative = row.alternative as HypothesisTestAlternative
    const result = twoSampleKolmogorovSmirnovTest(row.first, row.second, { alternative })
    const expected = Number(row.pValue)
    const allowedError = row.method === 'exact' && expected < 1e-5 ? 1e-15 : expected * 1e-10
    expect(result).toMatchObject({ method: row.method, alternative })
    expect(result.statistic).toBeCloseTo(Number(row.statistic), 15)
    expect(Math.abs(result.pValue - expected)).toBeLessThanOrEqual(allowedError)
  })

  it.each([
    ['two-sided', 1, 1 / 3],
    ['greater', 1, 1 / 6],
    ['less', 0, 1],
  ] as const)('computes the exact %s tail for disjoint samples', (alternative, statistic, pValue) => {
    const first = new Float64Array([1, 0])
    const result = twoSampleKolmogorovSmirnovTest(first, [3, 2], { alternative })
    expect(result).toMatchObject({ statistic, alternative, method: 'exact' })
    expect(result.pValue).toBeCloseTo(pValue, 14)
    expect(Array.from(first)).toEqual([1, 0])
  })

  it('advances both empirical CDFs before comparing a pooled tie', () => {
    const result = twoSampleKolmogorovSmirnovTest([0, 1], [0, 1])
    expect(result).toEqual({ statistic: 0, pValue: 1, alternative: 'two-sided', method: 'asymptotic' })
  })

  it('selects asymptotic evaluation for a tie inside one sample', () => {
    const result = twoSampleKolmogorovSmirnovTest([0, 0], [1, 2])
    expect(result).toMatchObject({ statistic: 1, method: 'asymptotic' })
  })

  it.each([
    [[], [0], 'EMPTY_SAMPLE'],
    [[0], [], 'EMPTY_SAMPLE'],
    [[0], [NaN], 'NON_FINITE_SAMPLE'],
    [[Infinity], [0], 'NON_FINITE_SAMPLE'],
  ] as const)('validates samples %j and %j', (first, second, code) => {
    const error = captureError(() => twoSampleKolmogorovSmirnovTest(first, second))
    expect(error).toBeInstanceOf(HypothesisTestInvalidInputError)
    expect(error).toMatchObject({ code })
  })
})
