import { splitmix32 } from '@knotkit/prng'
import { Probability, exponentialDistribution } from 'src'
import { customContinuousDistribution } from '../../src/custom-continuous-distribution'

const failure = (code: string) => expect.objectContaining({ packageName: '@knotkit/distribution', code })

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
    expect(law.cumulativeProbability(-1)).toBe(0)
    expect(law.cumulativeProbability(Infinity)).toBe(1)
    expect(law.quantile(Probability.make(0))).toBe(0)
    expect(() => law.cumulativeProbability(0.5)).toThrowError(failure('INVALID_CALLBACK_VALUE'))
    expect(() => law.logDensity(0.5)).toThrowError(failure('INVALID_CALLBACK_VALUE'))
    expect(() => law.quantile(Probability.make(0.5))).toThrowError(failure('INVALID_CALLBACK_VALUE'))
    expect(() => law.density(NaN)).toThrowError(failure('INVALID_ARGUMENT'))
  })

  it('rejects an unbounded CDF that never brackets the requested probability', () => {
    const law = customContinuousDistribution({
      lowerBound: 0,
      upperBound: Infinity,
      cumulativeProbability: () => 0.25,
      density: () => 0,
    })
    expect(() => law.quantile(Probability.make(0.5))).toThrowError(failure('QUANTILE_NOT_BRACKETED'))
  })
})
