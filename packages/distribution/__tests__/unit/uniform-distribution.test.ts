import { describe, expect, it } from 'bun:test'
import { scriptedRandomSource } from 'knotkit/testing'
import { uniformDistribution } from '../../src/uniform-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('uniformDistribution', () => {
  it.each(fixtures.families.uniform.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = uniformDistribution(row.parameters)

    expect(continuousEvaluationError(distribution, row, 1e-12)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.uniform.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = uniformDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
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
      expect.objectContaining({
        code: 'INVALID_PARAMETER',
        message: 'uniformDistribution: upperBound must be a finite number above lowerBound, received 1',
      }),
    )
  })
})
