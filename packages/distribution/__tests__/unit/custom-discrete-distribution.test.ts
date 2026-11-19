import { Probability, poissonDistribution } from 'src'
import { customDiscreteDistribution } from '../../src/custom-discrete-distribution'

const failure = (code: string) => expect.objectContaining({ packageName: '@knotkit/distribution', code })

describe('customDiscreteDistribution', () => {
  it('rebuilds a Poisson law from its mass function', () => {
    const poisson = poissonDistribution({ mean: 3 })
    const law = customDiscreteDistribution({ lowerBound: 0, upperBound: 30, probability: poisson.probability })
    for (const value of [0, 1, 2.5, 3, 5, 9, 18]) {
      expect(law.probability(value)).toBe(poisson.probability(value))
      expect(law.cumulativeProbability(value)).toBeCloseTo(poisson.cumulativeProbability(value), 12)
      expect(law.survivalProbability(value)).toBeCloseTo(poisson.survivalProbability(value), 12)
    }
    for (const p of [0.01, 0.3, 0.5, 0.75, 0.999].map(Probability.make)) {
      expect(law.quantile(p)).toBe(poisson.quantile(p))
    }
    expect(law.quantile(Probability.make(0))).toBe(0)
    expect(law.quantile(Probability.make(1))).toBe(30)
  })

  it('uses the first crossing on a plateau', () => {
    const law = customDiscreteDistribution({
      lowerBound: 0,
      upperBound: 2,
      probability: (value) => (value === 1 ? 0 : 0.5),
      cumulativeProbability: () => 0.5,
    })
    expect(law.quantile(Probability.make(0.5))).toBe(0)
    expect(law.quantile(Probability.make(0.5 + 2 ** -53))).toBe(2)
  })

  it('requires a CDF for infinite support', () => {
    expect(() =>
      customDiscreteDistribution({ lowerBound: 0, upperBound: Infinity, probability: () => 0 }),
    ).toThrowError(failure('INVALID_PARAMETER'))
    const poisson = poissonDistribution({ mean: 2 })
    const law = customDiscreteDistribution({
      lowerBound: 0,
      upperBound: Infinity,
      probability: poisson.probability,
      cumulativeProbability: poisson.cumulativeProbability,
    })
    expect(law.quantile(Probability.make(0.999))).toBe(poisson.quantile(Probability.make(0.999)))
    expect(law.quantile(Probability.make(1))).toBe(Infinity)
  })

  it('validates callbacks at the operation that consumes their output', () => {
    const law = customDiscreteDistribution({
      lowerBound: 0,
      upperBound: 4,
      probability: () => NaN,
      cumulativeProbability: () => 1.2,
    })
    expect(law.probability(-1)).toBe(0)
    expect(law.cumulativeProbability(Infinity)).toBe(1)
    expect(() => law.probability(2)).toThrowError(failure('INVALID_CALLBACK_VALUE'))
    expect(() => law.cumulativeProbability(1.5)).toThrowError(failure('INVALID_CALLBACK_VALUE'))
    expect(() => law.survivalProbability(NaN)).toThrowError(failure('INVALID_ARGUMENT'))
  })
})
