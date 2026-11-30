import { describe, expect, it } from 'bun:test'
import { logNormalDistribution } from '../../src/log-normal-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('logNormalDistribution', () => {
  it.each(fixtures.families.logNormal.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = logNormalDistribution(row.parameters)

    expect(continuousEvaluationError(distribution, row, 1e-14)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.logNormal.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = logNormalDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it('rejects a zero log standard deviation and names the field', () => {
    expect(() => logNormalDistribution({ logMean: 0, logStandardDeviation: 0 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('logStandardDeviation') }),
    )
  })
})
