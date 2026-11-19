import { Probability } from '@knotkit/distribution'
import { chiSquaredGoodnessOfFitTest } from 'src/chi-squared-goodness-of-fit-test'
import fixtures from '../fixtures/reference-values.json'
import { referencePValueError } from '../support/reference-p-value'

describe('chiSquaredGoodnessOfFitTest', () => {
  it.each(fixtures.chiSquared)('matches the statistic and upper tail at $observed with options $options', (row) => {
    const result = chiSquaredGoodnessOfFitTest(row.observed, row.probabilities.map(Probability.make), row.options)
    const statistic = Number(row.statistic)
    const statisticError = result.statistic === statistic ? 0 : Math.abs(result.statistic - statistic)
    expect(statisticError).toBeLessThanOrEqual(Number.isFinite(statistic) ? 1e-12 * Math.max(1, statistic) : 0)
    expect(result.degreesOfFreedom).toBe(row.degreesOfFreedom)
    expect(result.minimumExpectedCount).toBeCloseTo(Number(row.minimumExpectedCount), 12)
    expect(referencePValueError(result.pValue, row.pValue)).toBeLessThanOrEqual(1e-12)
  })

  it('reports the Pearson statistic and the upper tail', () => {
    const result = chiSquaredGoodnessOfFitTest(Uint32Array.of(11, 9, 20), [0.2, 0.3, 0.5].map(Probability.make))
    expect(result).toMatchObject({
      statistic: 1.875,
      method: 'asymptotic',
      degreesOfFreedom: 2,
      minimumExpectedCount: 8,
    })
    expect(result.pValue).toBeCloseTo(Math.exp(-1.875 / 2), 14)
    expectTypeOf(result.pValue).toEqualTypeOf<Probability>()
    expectTypeOf(chiSquaredGoodnessOfFitTest).parameter(1).toEqualTypeOf<ArrayLike<Probability>>()
  })

  it('reduces degrees of freedom for fitted parameters', () => {
    const result = chiSquaredGoodnessOfFitTest([7, 9, 4], [0.4, 0.4, 0.2].map(Probability.make), {
      estimatedParameterCount: 1,
    })
    expect(result.degreesOfFreedom).toBe(1)
  })

  it('drops categories that have zero expected and observed counts', () => {
    const result = chiSquaredGoodnessOfFitTest([10, 0, 10], [0.5, 0, 0.5].map(Probability.make))
    expect(result).toMatchObject({ statistic: 0, pValue: 1, degreesOfFreedom: 1, minimumExpectedCount: 10 })
  })

  it('reports a zero p-value for a positive observation at zero expectation even after pooling', () => {
    const result = chiSquaredGoodnessOfFitTest([9, 1, 20], [0.3, 0, 0.7].map(Probability.make), {
      minimumExpectedCount: 5,
    })
    expect(result).toMatchObject({ statistic: Infinity, pValue: 0, degreesOfFreedom: 1, minimumExpectedCount: 9 })
  })

  it.each([
    { observed: [1, 2], probabilities: [1], code: 'LENGTH_MISMATCH' },
    { observed: [1], probabilities: [1], code: 'TOO_FEW_CATEGORIES' },
    { observed: [1, -1], probabilities: [0.5, 0.5], code: 'INVALID_COUNT' },
    { observed: [1, 2], probabilities: [0.25, 0.5], code: 'INVALID_PROBABILITIES' },
    { observed: [0, 0], probabilities: [0.5, 0.5], code: 'ZERO_TOTAL_COUNT' },
    { observed: [2, 0], probabilities: [1, 0], code: 'INVALID_DEGREES_OF_FREEDOM' },
  ])('rejects input with $code', ({ observed, probabilities, code }) => {
    expect(() => chiSquaredGoodnessOfFitTest(observed, probabilities.map(Probability.make))).toThrowError(
      expect.objectContaining({ code }),
    )
  })

  it('rejects pooling that leaves fewer than two categories', () => {
    expect(() =>
      chiSquaredGoodnessOfFitTest([5, 4, 1], [0.4, 0.5, 0.1].map(Probability.make), { minimumExpectedCount: 6 }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_DEGREES_OF_FREEDOM' }))
  })

  it('rejects a nonfinite pooling threshold', () => {
    expect(() =>
      chiSquaredGoodnessOfFitTest([5, 4], [0.5, 0.5].map(Probability.make), { minimumExpectedCount: Infinity }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION' }))
  })
})
