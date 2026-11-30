import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { fDistribution } from '../../src/f-distribution'
import { Probability } from '../../src/probability'
import { studentTDistribution } from '../../src/student-t-distribution'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('fDistribution', () => {
  it.each(fixtures.families.f.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = fDistribution(row.parameters)

    expect(continuousEvaluationError(distribution, row, 1e-10)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.f.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = fDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([
    [1, 0.3],
    [1, 5],
    [4, 0.01],
    [9, 12],
    [40, 2.5],
  ])('is the square of a Student t variable at (1, %s) with x = %s', (degreesOfFreedom, x) => {
    const f = fDistribution({ numeratorDegreesOfFreedom: 1, denominatorDegreesOfFreedom: degreesOfFreedom })
    const t = studentTDistribution({ degreesOfFreedom })
    const root = Math.sqrt(x)

    expect(f.cumulativeProbability(x)).toBeCloseTo(t.cumulativeProbability(root) - t.cumulativeProbability(-root), 13)
    expect(f.survivalProbability(x)).toBeCloseTo(2 * t.survivalProbability(root), 13)
    expect(f.density(x)).toBeCloseTo(t.density(root) / root, 12)
  })

  it.each([
    [3, 7, 0.4],
    [10, 2.5, 3],
    [0.5, 8, 1],
    [50, 50, 1.2],
  ])('satisfies F(%s, %s) at x = %s by reciprocal symmetry', (d1, d2, x) => {
    const forward = fDistribution({ numeratorDegreesOfFreedom: d1, denominatorDegreesOfFreedom: d2 })
    const reverse = fDistribution({ numeratorDegreesOfFreedom: d2, denominatorDegreesOfFreedom: d1 })

    expect(forward.cumulativeProbability(x)).toBeCloseTo(1 - reverse.cumulativeProbability(1 / x), 13)
    expect(forward.survivalProbability(x)).toBeCloseTo(reverse.cumulativeProbability(1 / x), 13)
    const p = Probability.make(0.3)

    expect(forward.quantile(p) * reverse.quantile(Probability.make(0.7))).toBeCloseTo(1, 9)
  })

  it.each([0.01, 0.5, 1, 7, 90])('matches the closed form with two numerator degrees at x = %s', (x) => {
    const law = fDistribution({ numeratorDegreesOfFreedom: 2, denominatorDegreesOfFreedom: 5 })

    expect(law.survivalProbability(x)).toBeCloseTo((1 + (2 * x) / 5) ** -2.5, 14)
  })

  it.each([
    [0.5, Infinity],
    [1, Infinity],
    [2, 1],
    [4, 0],
  ])('uses the zero-end density limit for %s numerator degrees of freedom', (numerator, limit) => {
    const law = fDistribution({ numeratorDegreesOfFreedom: numerator, denominatorDegreesOfFreedom: 5 })

    expect(law.density(0)).toBe(limit)
    expect(law.logDensity(0)).toBe(Math.log(limit))
  })

  it.each([
    [2, Infinity],
    [3, 3],
    [10, 1.25],
  ])('reports the mean at %s denominator degrees of freedom', (denominator, mean) => {
    expect(fDistribution({ numeratorDegreesOfFreedom: 5, denominatorDegreesOfFreedom: denominator }).mean).toBe(mean)
  })

  it.each([
    [2, NaN],
    [3, Infinity],
    [10, (2 * 100 * 13) / (5 * 64 * 6)],
  ])('reports the variance at %s denominator degrees of freedom', (denominator, variance) => {
    const law = fDistribution({ numeratorDegreesOfFreedom: 5, denominatorDegreesOfFreedom: denominator })

    expect(Math.abs(law.variance - variance) <= 1e-12 || Object.is(law.variance, variance)).toBe(true)
  })

  it('reports raw moments below half the denominator degrees and infinity at or above', () => {
    const law = fDistribution({ numeratorDegreesOfFreedom: 4, denominatorDegreesOfFreedom: 9 })

    expect(law.rawMoment(0)).toBe(1)
    expect(law.rawMoment(2)).toBeCloseTo(law.variance + law.mean ** 2, 12)
    expect(law.rawMoment(5)).toBe(Infinity)
  })

  it('draws a finite positive replayable sequence with the sample mean near its mean', () => {
    const law = fDistribution({ numeratorDegreesOfFreedom: 6, denominatorDegreesOfFreedom: 30 })
    const first = splitmix32(20261119)
    const second = splitmix32(20261119)
    const values = Array.from({ length: 20_000 }, () => law.draw(first))

    expect(Array.from({ length: 20 }, () => law.draw(second))).toEqual(values.slice(0, 20))
    expect(values.every((value) => Number.isFinite(value) && value > 0)).toBe(true)
    const mean = values.reduce((total, value) => total + value, 0) / values.length

    expect(Math.abs(mean / law.mean - 1)).toBeLessThan(0.03)
  })

  it.each([
    [{ numeratorDegreesOfFreedom: 0, denominatorDegreesOfFreedom: 3 }, 'numeratorDegreesOfFreedom'],
    [{ numeratorDegreesOfFreedom: 3, denominatorDegreesOfFreedom: -1 }, 'denominatorDegreesOfFreedom'],
    [{ numeratorDegreesOfFreedom: 3, denominatorDegreesOfFreedom: NaN }, 'denominatorDegreesOfFreedom'],
    [{ numeratorDegreesOfFreedom: Infinity, denominatorDegreesOfFreedom: 3 }, 'numeratorDegreesOfFreedom'],
  ])('rejects invalid parameters and names the field', (parameters, field) => {
    expect(() => fDistribution(parameters)).toThrowError(
      expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining(field) }),
    )
  })
})
