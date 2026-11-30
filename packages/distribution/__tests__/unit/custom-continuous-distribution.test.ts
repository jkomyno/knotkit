import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { Probability, exponentialDistribution } from '../../src'
import { customContinuousDistribution } from '../../src/custom-continuous-distribution'
import { invalidInput } from '../support/errors'

describe('customContinuousDistribution', () => {
  it('rebuilds the exponential law for quantiles and draws', () => {
    const exponential = exponentialDistribution({ rate: 2 })
    const law = customContinuousDistribution({
      lowerBound: 0,
      upperBound: Infinity,
      cumulativeProbability: exponential.cumulativeProbability,
      density: exponential.density,
      survivalProbability: exponential.survivalProbability,
    })

    for (const p of [1e-20, 0.1, 0.5, 0.95, 1 - 2 ** -53].map(Probability.make)) {
      expect(law.quantile(p) / exponential.quantile(p)).toBeCloseTo(1, 12)
    }

    const first = splitmix32(163)
    const second = splitmix32(163)

    expect(law.draw(first)).toBeCloseTo(exponential.draw(second), 12)
    expect(law.density(-1)).toBe(0)
    expect(law.logDensity(-1)).toBe(-Infinity)
    expect(law.density(0)).toBe(2)
    expect(law.survivalProbability(80)).toBe(exponential.survivalProbability(80))
  })

  it('validates values at evaluation time', () => {
    const law = customContinuousDistribution({
      lowerBound: 0,
      upperBound: 1,
      cumulativeProbability: () => 1.2,
      density: () => -1,
      quantile: () => 2,
    })

    expect(law.cumulativeProbability(-1)).toBe<unknown>(0)
    expect(law.cumulativeProbability(Infinity)).toBe<unknown>(1)
    expect(law.quantile(Probability.make(0))).toBe(0)
    expect(() => law.cumulativeProbability(0.5)).toThrowError(
      expect.objectContaining({
        code: 'INVALID_CALLBACK_VALUE',
        message:
          'custom-continuous: the cumulativeProbability callback must return a probability in [0, 1], received 1.2 at 0.5',
      }),
    )
    expect(() => law.logDensity(0.5)).toThrowError(invalidInput('INVALID_CALLBACK_VALUE'))
    expect(() => law.quantile(Probability.make(0.5))).toThrowError(invalidInput('INVALID_CALLBACK_VALUE'))
    expect(() => law.density(NaN)).toThrowError(invalidInput('INVALID_ARGUMENT'))
  })

  it('rejects an unbounded CDF that never brackets the requested probability', () => {
    const law = customContinuousDistribution({
      lowerBound: 0,
      upperBound: Infinity,
      cumulativeProbability: () => 0.25,
      density: () => 0,
    })

    expect(() => law.quantile(Probability.make(0.5))).toThrowError(
      expect.objectContaining({
        code: 'QUANTILE_NOT_BRACKETED',
        message: 'custom-continuous.quantile: the cumulative probability never reaches 0.5 on [0, Infinity]',
      }),
    )
  })

  it('finds the first point of a flat region', () => {
    const law = customContinuousDistribution({
      lowerBound: 0,
      upperBound: 3,
      cumulativeProbability: (x) => (x < 1 ? 0.5 * x : x <= 2 ? 0.5 : 0.5 + 0.5 * (x - 2)),
      density: (x) => (x > 1 && x < 2 ? 0 : 0.5),
    })

    expect(law.quantile(Probability.make(0.5))).toBe(1)
  })

  it('reaches the first point of a jump using points inside the support', () => {
    const evaluations: number[] = []
    const law = customContinuousDistribution({
      lowerBound: 0,
      upperBound: 4,
      cumulativeProbability: (x) => {
        evaluations.push(x)
        return x < 1.25 ? 0.5 : 1
      },
      density: () => 0,
    })

    expect(law.quantile(Probability.make(0.7))).toBe(1.25)
    expect(evaluations.length).toBeLessThan(64)
    expect(evaluations.every((x) => x >= 0 && x <= 4)).toBe(true)
  })
})
