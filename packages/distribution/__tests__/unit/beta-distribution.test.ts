import { splitmix32 } from '@knotkit/prng'
import { scriptedRandomSource } from '@knotkit/testing'
import { betaDistribution } from '../../src/beta-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError, invalidArgument } from '../support/continuous-accuracy'

describe('betaDistribution', () => {
  it.each(fixtures.families.beta.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = betaDistribution(row.parameters)
    expect(
      continuousEvaluationError(
        distribution,
        row,
        Math.min(row.parameters.alpha, row.parameters.beta) >= 1e3 ? 1e-10 : 5e-12,
      ),
    ).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.beta.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = betaDistribution(row.parameters)
    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([
    [Number.NEGATIVE_INFINITY, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1, 0],
  ] as const)('uses the support limits at %s', (x, density, cumulative, survival) => {
    const distribution = betaDistribution({ alpha: 2, beta: 3 })
    expect(distribution.density(x)).toBe(density)
    expect(distribution.logDensity(x)).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.cumulativeProbability(x)).toBe(cumulative)
    expect(distribution.survivalProbability(x)).toBe(survival)
  })

  it('returns the support ends for probability endpoints', () => {
    const distribution = betaDistribution({ alpha: 2, beta: 3 })
    expect(distribution.quantile(Probability.make(0))).toBe(0)
    expect(distribution.quantile(Probability.make(1))).toBe(1)
  })

  it('preserves a representable subnormal ratio of two boosted gamma draws', () => {
    const law = betaDistribution({ alpha: 0.001, beta: 0.001 })
    const random = scriptedRandomSource([
      0x80000000, 0, 0x80000000, 0, 0x40000000, 0, 0x80000000, 0, 0x80000000, 0, 0x84000000, 0,
    ])
    // The shared gamma factors cancel, leaving the ratio of the boost uniforms raised to 1 / 0.001.
    const expected = Number('4.03685154e-315')
    expect(Math.abs(law.draw(random.source) - expected)).toBeLessThanOrEqual(2 * Number.MIN_VALUE)
  })

  it('rejects NaN evaluations', () => {
    const distribution = betaDistribution({ alpha: 2, beta: 3 })
    expect(() => distribution.density(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.logDensity(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.cumulativeProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.survivalProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.quantile(NaN as Probability)).toThrowError(expect.objectContaining(invalidArgument))
  })

  it('replays a seeded draw sequence', () => {
    const distribution = betaDistribution({ alpha: 2, beta: 3 })
    const first = splitmix32(20261119)
    const second = splitmix32(20261119)
    expect(Array.from({ length: 64 }, () => distribution.draw(first))).toEqual(
      Array.from({ length: 64 }, () => distribution.draw(second)),
    )
  })

  it.each([
    [0.5, 3, Infinity, 0],
    [1, 1.1, 1.1, 0],
    [3, 0.5, 0, Infinity],
    [1.1, 1, 0, 1.1],
  ])('uses the interior endpoint limits for shapes %s and %s', (alpha, beta, lower, upper) => {
    const distribution = betaDistribution({ alpha, beta })
    expect(distribution.density(0)).toBe(lower)
    expect(distribution.density(1)).toBe(upper)
    expect(distribution.logDensity(0)).toBe(Math.log(lower))
    expect(distribution.logDensity(1)).toBe(Math.log(upper))
  })

  it('draws inside the support when both small-shape factors can underflow', () => {
    const distribution = betaDistribution({ alpha: 0.001, beta: 0.001 })
    const random = splitmix32(20261119)
    const values = Array.from({ length: 128 }, () => distribution.draw(random))
    expect(values.every((value) => value > 0 && value < 1)).toBe(true)
  })
})
