import { scriptedRandomSource } from '@knotkit/testing'
import { uniformDistribution } from '../../src/uniform-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError, invalidArgument } from '../support/continuous-accuracy'

describe('uniformDistribution', () => {
  it.each(fixtures.families.uniform.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = uniformDistribution(row.parameters)
    expect(continuousEvaluationError(distribution, row, 1e-12)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.uniform.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = uniformDistribution(row.parameters)
    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([
    [Number.NEGATIVE_INFINITY, 0, 0, 1],
    [Number.POSITIVE_INFINITY, 0, 1, 0],
  ] as const)('uses the support limits at %s', (x, density, cumulative, survival) => {
    const distribution = uniformDistribution({ lowerBound: 0, upperBound: 1 })
    expect(distribution.density(x)).toBe(density)
    expect(distribution.logDensity(x)).toBe(Number.NEGATIVE_INFINITY)
    expect(distribution.cumulativeProbability(x)).toBe(cumulative)
    expect(distribution.survivalProbability(x)).toBe(survival)
  })

  it('returns the support ends for probability endpoints', () => {
    const distribution = uniformDistribution({ lowerBound: 0, upperBound: 1 })
    expect(distribution.quantile(Probability.make(0))).toBe(0)
    expect(distribution.quantile(Probability.make(1))).toBe(1)
  })

  it('rejects NaN evaluations', () => {
    const distribution = uniformDistribution({ lowerBound: 0, upperBound: 1 })
    expect(() => distribution.density(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.logDensity(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.cumulativeProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.survivalProbability(NaN)).toThrowError(expect.objectContaining(invalidArgument))
    expect(() => distribution.quantile(NaN as Probability)).toThrowError(expect.objectContaining(invalidArgument))
  })

  it('uses two words per draw', () => {
    const random = scriptedRandomSource([0x8000_0000, 0x8000_0000])
    const value = uniformDistribution({ lowerBound: 0, upperBound: 1 }).draw(random.source)
    expect(value).toBeGreaterThanOrEqual(0)
    expect(value).toBeLessThan(1)
    expect(random.drawsConsumed()).toBe(2)
  })

  it('excludes the upper bound when the endpoints are adjacent doubles', () => {
    const random = scriptedRandomSource([0xffff_ffff, 0xffff_ffff])
    const distribution = uniformDistribution({ lowerBound: 1, upperBound: 1 + Number.EPSILON })
    expect(distribution.draw(random.source)).toBe(1)
    expect(random.drawsConsumed()).toBe(2)
  })

  it('includes both bounds in the density support', () => {
    const distribution = uniformDistribution({ lowerBound: -1, upperBound: 1 })
    expect([-2, -1, 1, 2].map((x) => distribution.density(x))).toEqual([0, 0.5, 0.5, 0])
  })

  it('rejects equal bounds and names the field', () => {
    expect(() => uniformDistribution({ lowerBound: 1, upperBound: 1 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('upperBound') }),
    )
  })
})
