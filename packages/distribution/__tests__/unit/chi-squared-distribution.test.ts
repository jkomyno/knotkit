import { splitmix32 } from '@knotkit/prng'
import { chiSquaredDistribution } from '../../src/chi-squared-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError, invalidArgument } from '../support/continuous-accuracy'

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

  it.each([
    [Number.NEGATIVE_INFINITY, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1, 0],
  ] as const)('uses the support limits at %s', (x, density, cumulative, survival) => {
    const distribution = chiSquaredDistribution({ degreesOfFreedom: 3 })
    expect(distribution.density(x)).toBe(density)
    expect(distribution.logDensity(x)).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.cumulativeProbability(x)).toBe(cumulative)
    expect(distribution.survivalProbability(x)).toBe(survival)
  })

  it('returns the support ends for probability endpoints', () => {
    const distribution = chiSquaredDistribution({ degreesOfFreedom: 3 })
    expect(distribution.quantile(Probability.make(0))).toBe(0)
    expect(distribution.quantile(Probability.make(1))).toBe(Infinity)
  })

  it('rejects NaN evaluations', () => {
    const distribution = chiSquaredDistribution({ degreesOfFreedom: 3 })
    expect(() => distribution.density(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.logDensity(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.cumulativeProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.survivalProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.quantile(NaN as Probability)).toThrowError(expect.objectContaining(invalidArgument))
  })

  it('replays a seeded draw sequence', () => {
    const distribution = chiSquaredDistribution({ degreesOfFreedom: 3 })
    const first = splitmix32(20261119)
    const second = splitmix32(20261119)
    expect(Array.from({ length: 64 }, () => distribution.draw(first))).toEqual(
      Array.from({ length: 64 }, () => distribution.draw(second)),
    )
  })

  it('rejects zero degrees of freedom and names the field', () => {
    expect(() => chiSquaredDistribution({ degreesOfFreedom: 0 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('degreesOfFreedom') }),
    )
  })
})
