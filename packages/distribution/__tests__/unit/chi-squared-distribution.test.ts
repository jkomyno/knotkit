import { describe, expect, it } from 'bun:test'
import { chiSquaredDistribution } from '../../src/chi-squared-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('chiSquaredDistribution', () => {
  it.each(fixtures.families.chiSquared.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = chiSquaredDistribution(row.parameters)

    expect(
      continuousEvaluationError(distribution, row, row.parameters.degreesOfFreedom >= 2e3 ? 1e-10 : 1e-12),
    ).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.chiSquared.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = chiSquaredDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it('rejects zero degrees of freedom and names the field', () => {
    expect(() => chiSquaredDistribution({ degreesOfFreedom: 0 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('degreesOfFreedom') }),
    )
  })
})
