import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { gammaDistribution } from '../../src/gamma-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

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
