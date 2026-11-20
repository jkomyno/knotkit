import { type ContinuousDistribution, type DiscreteDistribution, Probability } from '../../src'
import { clampProbability } from '../../src/internal/probability-clamp'

describe('Probability.make', () => {
  it.each([0, 0.5, 1])('accepts %s as a primitive', (value) => {
    expect(Probability.make(value)).toBe(value)
  })

  it.each([-0.1, 1.1, NaN, 95])('rejects %s outside the closed unit interval', (value) => {
    expect(() => Probability.make(value)).toThrowError(
      expect.objectContaining({
        moduleName: 'knotkit/distribution',
        _tag: 'InvalidInputError',
        code: 'INVALID_PROBABILITY',
      }),
    )
  })

  it('uses the opaque probability type in quantiles and cumulative probabilities', () => {
    expectTypeOf<ContinuousDistribution['quantile']>().parameter(0).toEqualTypeOf<Probability>()
    expectTypeOf<DiscreteDistribution['quantile']>().parameter(0).toEqualTypeOf<Probability>()
    expectTypeOf<ContinuousDistribution['cumulativeProbability']>().returns.toEqualTypeOf<Probability>()
    expectTypeOf<DiscreteDistribution['probability']>().returns.toEqualTypeOf<Probability>()
  })
})

describe('clampProbability', () => {
  it('rounds a kernel result above one down to one and canonicalizes zero', () => {
    expect(clampProbability(1 + 2 * Number.EPSILON)).toBe(1)
    expect(clampProbability(-0)).toBe(0)
  })
})
