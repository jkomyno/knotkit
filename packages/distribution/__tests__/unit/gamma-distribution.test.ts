import { splitmix32 } from '@knotkit/prng'
import { gammaDistribution } from '../../src/gamma-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError, invalidArgument } from '../support/continuous-accuracy'

describe('gammaDistribution', () => {
  it.each(fixtures.families.gamma.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = gammaDistribution(row.parameters)
    expect(
      continuousEvaluationError(distribution, row, row.parameters.shape >= 1e3 ? 1e-10 : 1e-12),
    ).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.gamma.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = gammaDistribution(row.parameters)
    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([
    [Number.NEGATIVE_INFINITY, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1, 0],
  ] as const)('uses the support limits at %s', (x, density, cumulative, survival) => {
    const distribution = gammaDistribution({ shape: 2, rate: 1 })
    expect(distribution.density(x)).toBe(density)
    expect(distribution.logDensity(x)).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.cumulativeProbability(x)).toBe(cumulative)
    expect(distribution.survivalProbability(x)).toBe(survival)
  })

  it('returns the support ends for probability endpoints', () => {
    const distribution = gammaDistribution({ shape: 2, rate: 1 })
    expect(distribution.quantile(Probability.make(0))).toBe(0)
    expect(distribution.quantile(Probability.make(1))).toBe(Infinity)
  })

  it('rejects NaN evaluations', () => {
    const distribution = gammaDistribution({ shape: 2, rate: 1 })
    expect(() => distribution.density(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.logDensity(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.cumulativeProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.survivalProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.quantile(NaN as Probability)).toThrowError(expect.objectContaining(invalidArgument))
  })

  it('replays a seeded draw sequence', () => {
    const distribution = gammaDistribution({ shape: 2, rate: 1 })
    const first = splitmix32(20261119)
    const second = splitmix32(20261119)
    expect(Array.from({ length: 64 }, () => distribution.draw(first))).toEqual(
      Array.from({ length: 64 }, () => distribution.draw(second)),
    )
  })

  it.each([
    [0.5, Infinity],
    [1, 1.1],
    [2, 0],
  ])('uses the interior density limit at zero for shape %s', (shape, density) => {
    const distribution = gammaDistribution({ shape, rate: 1.1 })
    expect(distribution.density(0)).toBe(density)
    expect(distribution.logDensity(0)).toBe(Math.log(density))
  })

  it('draws inside the support even when the small-shape boost underflows', () => {
    const distribution = gammaDistribution({ shape: 0.001, rate: 1 })
    const random = splitmix32(20261119)
    const values = Array.from({ length: 128 }, () => distribution.draw(random))
    expect(values.every((value) => Number.isFinite(value) && value > 0)).toBe(true)
    expect(values).toContain(Number.MIN_VALUE)
  })
})
