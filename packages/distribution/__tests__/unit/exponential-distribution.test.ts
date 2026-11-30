import { describe, expect, it } from 'bun:test'
import { exponentialDistribution } from '../../src/exponential-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('exponentialDistribution', () => {
  it.each(fixtures.families.exponential.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = exponentialDistribution(row.parameters)

    expect(continuousEvaluationError(distribution, row, 1e-12)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.exponential.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = exponentialDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it('rejects an infinite rate and names the field', () => {
    expect(() => exponentialDistribution({ rate: Infinity })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('rate') }),
    )
  })
})
