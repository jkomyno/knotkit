import { describe, expect, it } from 'bun:test'
import { normalDistribution } from '../../src/normal-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('normalDistribution', () => {
  it.each(fixtures.families.normal.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = normalDistribution(row.parameters)

    expect(continuousEvaluationError(distribution, row, 1e-14)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.normal.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = normalDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it('returns ln √(2π) correctly rounded as the log density at the mean', () => {
    expect(normalDistribution({ mean: 0, standardDeviation: 1 }).logDensity(0)).toBe(-Number('0.91893853320467274178'))
  })

  it('rejects a zero standard deviation and names the field', () => {
    expect(() => normalDistribution({ mean: 0, standardDeviation: 0 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('standardDeviation') }),
    )
  })

  it('preserves an odd moment when the preceding even moment overflows', () => {
    const distribution = normalDistribution({ mean: 1e-200, standardDeviation: 1e6 })
    const expected = 1.1227557528557138e216

    expect(Math.abs(distribution.rawMoment(63) / expected - 1)).toBeLessThan(1e-12)
  })
})
