import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { scriptedRandomSource } from 'knotkit/testing'
import { betaDistribution } from '../../src/beta-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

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

  it('preserves a representable subnormal ratio of two boosted gamma draws', () => {
    const law = betaDistribution({ alpha: 0.001, beta: 0.001 })
    const random = scriptedRandomSource([
      0x80000000, 0, 0x80000000, 0, 0x40000000, 0, 0x80000000, 0, 0x80000000, 0, 0x84000000, 0,
    ])
    // The shared gamma factors cancel, leaving the ratio of the boost uniforms raised to 1 / 0.001.
    const expected = Number('4.03685154e-315')

    expect(Math.abs(law.draw(random.source) - expected)).toBeLessThanOrEqual(2 * Number.MIN_VALUE)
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

  it('rejects a shape outside its range and states the range', () => {
    expect(() => betaDistribution({ alpha: 0, beta: 1 })).toThrowError(
      expect.objectContaining({
        code: 'INVALID_PARAMETER',
        message: 'betaDistribution: alpha must be a finite number in [0.001, 100000], received 0',
      }),
    )
  })

  it('draws inside the support when both small-shape factors can underflow', () => {
    const distribution = betaDistribution({ alpha: 0.001, beta: 0.001 })
    const random = splitmix32(20261119)
    const values = Array.from({ length: 128 }, () => distribution.draw(random))

    expect(values.every((value) => value > 0 && value < 1)).toBe(true)
  })
})
