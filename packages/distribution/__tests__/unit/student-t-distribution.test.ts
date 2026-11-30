import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { studentTDistribution } from '../../src/student-t-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { continuousEvaluationError, continuousQuantileError } from '../support/continuous-accuracy'

describe('studentTDistribution', () => {
  it.each(fixtures.families.studentT.evaluation)('matches independent density and tail references at $x', (row) => {
    const distribution = studentTDistribution(row.parameters)

    expect(continuousEvaluationError(distribution, row, 1e-10)).toBeLessThanOrEqual(1)
  })

  it.each(fixtures.families.studentT.quantiles)('inverts the cumulative probability $probability', (row) => {
    const distribution = studentTDistribution(row.parameters)

    expect(continuousQuantileError(distribution, row)).toBeLessThanOrEqual(1)
  })

  it.each([-1e6, -30, -2, -0.3, 0, 0.5, 4, 1e4])(
    'is the Cauchy distribution at one degree of freedom (x = %s)',
    (x) => {
      const law = studentTDistribution({ degreesOfFreedom: 1 })

      expect(law.cumulativeProbability(x)).toBeCloseTo(0.5 + Math.atan(x) / Math.PI, 14)
      expect(law.density(x)).toBeCloseTo(1 / (Math.PI * (1 + x * x)), 14)
    },
  )

  it.each([-20, -1.5, 0, 0.25, 3, 80])('matches the closed form at two degrees of freedom (x = %s)', (x) => {
    const law = studentTDistribution({ degreesOfFreedom: 2 })

    expect(law.cumulativeProbability(x)).toBeCloseTo(0.5 + x / (2 * Math.sqrt(2 + x * x)), 14)
    expect(law.density(x)).toBeCloseTo((2 + x * x) ** -1.5, 14)
  })

  it('converges to the standard normal for large degrees of freedom', () => {
    const law = studentTDistribution({ degreesOfFreedom: 1e5 })

    expect(law.density(0)).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 5)
    expect(law.quantile(Probability.make(0.975))).toBeCloseTo(1.959964, 4)
  })

  it('is symmetric about zero', () => {
    const law = studentTDistribution({ degreesOfFreedom: 3.7 })

    for (const x of [0.1, 1, 6, 300]) {
      expect(law.cumulativeProbability(-x)).toBe(law.survivalProbability(x))
      expect(law.density(-x)).toBe(law.density(x))
    }

    expect(law.cumulativeProbability(0)).toBe<unknown>(0.5)
    expect(law.quantile(Probability.make(0.5))).toBeCloseTo(0, 15)
  })

  it('decays as a power law in the far tail', () => {
    const law = studentTDistribution({ degreesOfFreedom: 5 })
    const ratio = law.cumulativeProbability(-1e30) / law.cumulativeProbability(-1e29)

    expect(Math.abs(ratio / 1e-5 - 1)).toBeLessThan(1e-9)
  })

  it.each([
    [0.5, NaN, NaN],
    [1, NaN, NaN],
    [1.5, 0, Infinity],
    [2, 0, Infinity],
    [4, 0, 2],
    [10, 0, 1.25],
  ])('reports the mean and variance at %s degrees of freedom', (degreesOfFreedom, mean, variance) => {
    const law = studentTDistribution({ degreesOfFreedom })

    expect(law.mean).toBe(mean)
    expect(law.variance).toBe(variance)
  })

  it('reports raw moments by order against the degrees of freedom', () => {
    const law = studentTDistribution({ degreesOfFreedom: 6.5 })

    expect(law.rawMoment(0)).toBe(1)
    expect(law.rawMoment(3)).toBe(0)
    expect(law.rawMoment(4)).toBeCloseTo((3 * 6.5 ** 2) / ((6.5 - 2) * (6.5 - 4)), 12)
    expect(law.rawMoment(8)).toBe(Infinity)
    expect(law.rawMoment(7)).toBeNaN()
  })

  it('draws a finite replayable sequence with the sample variance near its variance', () => {
    const law = studentTDistribution({ degreesOfFreedom: 10 })
    const first = splitmix32(20261119)
    const second = splitmix32(20261119)
    const values = Array.from({ length: 20_000 }, () => law.draw(first))

    expect(Array.from({ length: 20 }, () => law.draw(second))).toEqual(values.slice(0, 20))
    expect(values.every(Number.isFinite)).toBe(true)
    const mean = values.reduce((total, value) => total + value, 0) / values.length
    const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length

    expect(Math.abs(mean)).toBeLessThan(0.05)
    expect(Math.abs(variance / law.variance - 1)).toBeLessThan(0.1)
  })

  it.each([0, -1, 0.05, 1e6, NaN, Infinity])(
    'rejects %s degrees of freedom and names the field',
    (degreesOfFreedom) => {
      expect(() => studentTDistribution({ degreesOfFreedom })).toThrowError(
        expect.objectContaining({ code: 'INVALID_PARAMETER', message: expect.stringContaining('degreesOfFreedom') }),
      )
    },
  )
})
