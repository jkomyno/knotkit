import { scriptedRandomSource } from '@knotkit/testing'
import { logNormalDistribution } from '../../src/log-normal-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError, invalidArgument } from '../support/continuous-accuracy'

describe('logNormalDistribution', () => {
  it.each(fixtures.families.logNormal.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = logNormalDistribution(row.parameters)
    expect(continuousEvaluationError(distribution, row, 1e-14)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.logNormal.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = logNormalDistribution(row.parameters)
    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([
    [Number.NEGATIVE_INFINITY, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1, 0],
  ] as const)('uses the support limits at %s', (x, density, cumulative, survival) => {
    const distribution = logNormalDistribution({ logMean: 0, logStandardDeviation: 1 })
    expect(distribution.density(x)).toBe(density)
    expect(distribution.logDensity(x)).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.cumulativeProbability(x)).toBe(cumulative)
    expect(distribution.survivalProbability(x)).toBe(survival)
  })

  it('returns the support ends for probability endpoints', () => {
    const distribution = logNormalDistribution({ logMean: 0, logStandardDeviation: 1 })
    expect(distribution.quantile(Probability.make(0))).toBe(0)
    expect(distribution.quantile(Probability.make(1))).toBe(Infinity)
  })

  it('rejects NaN evaluations', () => {
    const distribution = logNormalDistribution({ logMean: 0, logStandardDeviation: 1 })
    expect(() => distribution.density(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.logDensity(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.cumulativeProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.survivalProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.quantile(NaN as Probability)).toThrowError(expect.objectContaining(invalidArgument))
  })

  it('uses two words per draw', () => {
    const random = scriptedRandomSource([0x8000_0000, 0x8000_0000])
    const value = logNormalDistribution({ logMean: 0, logStandardDeviation: 1 }).draw(random.source)
    expect(value).toBeGreaterThanOrEqual(0)
    expect(value).toBeLessThan(Infinity)
    expect(random.drawsConsumed()).toBe(2)
  })

  it('rejects a zero log standard deviation and names the field', () => {
    expect(() => logNormalDistribution({ logMean: 0, logStandardDeviation: 0 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('logStandardDeviation') }),
    )
  })
})
