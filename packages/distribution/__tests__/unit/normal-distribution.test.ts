import { scriptedRandomSource } from '@knotkit/testing'
import { normalDistribution } from '../../src/normal-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError, invalidArgument } from '../support/continuous-accuracy'

describe('normalDistribution', () => {
  it.each(fixtures.families.normal.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = normalDistribution(row.parameters)
    expect(continuousEvaluationError(distribution, row, 1e-14)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.normal.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = normalDistribution(row.parameters)
    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([
    [Number.NEGATIVE_INFINITY, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1, 0],
  ] as const)('uses the support limits at %s', (x, density, cumulative, survival) => {
    const distribution = normalDistribution({ mean: 0, standardDeviation: 1 })
    expect(distribution.density(x)).toBe(density)
    expect(distribution.logDensity(x)).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.cumulativeProbability(x)).toBe(cumulative)
    expect(distribution.survivalProbability(x)).toBe(survival)
  })

  it('returns the support ends for probability endpoints', () => {
    const distribution = normalDistribution({ mean: 0, standardDeviation: 1 })
    expect(distribution.quantile(Probability.make(0))).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.quantile(Probability.make(1))).toBe(Infinity)
  })

  it('rejects NaN evaluations', () => {
    const distribution = normalDistribution({ mean: 0, standardDeviation: 1 })
    expect(() => distribution.density(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.logDensity(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.cumulativeProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.survivalProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.quantile(NaN as Probability)).toThrowError(expect.objectContaining(invalidArgument))
  })

  it('uses two words per draw', () => {
    const random = scriptedRandomSource([0x8000_0000, 0x8000_0000])
    const value = normalDistribution({ mean: 0, standardDeviation: 1 }).draw(random.source)
    expect(value).toBeGreaterThanOrEqual(Number.NEGATIVE_INFINITY)
    expect(value).toBeLessThan(Infinity)
    expect(random.drawsConsumed()).toBe(2)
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
