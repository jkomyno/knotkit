import { describe, expect, expectTypeOf, it } from 'bun:test'
import { Probability as DistributionProbability, uniformDistribution } from 'knotkit/distribution'
import {
  HYPOTHESIS_TEST_ERROR_CODES,
  HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES,
  HypothesisTestInvalidInputError,
  Probability,
  chiSquaredGoodnessOfFitTest,
  kolmogorovSmirnovTest,
  twoSampleKolmogorovSmirnovTest,
} from '../../src'

describe('HypothesisTestInvalidInputError', () => {
  it('reports a code and package name', () => {
    const error = new HypothesisTestInvalidInputError('EMPTY_SAMPLE', 'A sample is empty')

    expect(error).toMatchObject({
      moduleName: 'knotkit/hypothesis-test',
      _tag: 'InvalidInputError',
      code: 'EMPTY_SAMPLE',
    })
    expect(HYPOTHESIS_TEST_ERROR_CODES).toEqual(HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES)
  })

  it('rejects an array-like sample whose length cannot describe a sample', () => {
    const law = uniformDistribution({ lowerBound: 0, upperBound: 1 })

    expect(() => kolmogorovSmirnovTest({ length: NaN }, law)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/hypothesis-test', code: 'EMPTY_SAMPLE' }),
    )
  })

  it('rejects fractional category lengths instead of reading an extra category', () => {
    const observed = { 0: 2, 1: 2, 2: 2, length: 2.5 }
    const third = Probability.make(1 / 3)
    const probabilities = { 0: third, 1: third, 2: third, length: 2.5 }

    expect(() => chiSquaredGoodnessOfFitTest(observed, probabilities)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/hypothesis-test', code: 'TOO_FEW_CATEGORIES' }),
    )
  })
})

describe('array-like Kolmogorov–Smirnov samples', () => {
  it('uses the indexed values for both validation and analysis', () => {
    const law = uniformDistribution({ lowerBound: 0, upperBound: 1 })
    const sample = {
      0: 0.5,
      length: 1,
      *[Symbol.iterator]() {
        yield Infinity
      },
    }

    expect(kolmogorovSmirnovTest(sample, law)).toEqual(kolmogorovSmirnovTest([0.5], law))
    expect(twoSampleKolmogorovSmirnovTest(sample, [0.75], { alternative: 'greater' })).toEqual(
      twoSampleKolmogorovSmirnovTest([0.5], [0.75], { alternative: 'greater' }),
    )
  })
})

describe('Probability', () => {
  it('re-exports the original constructor', () => {
    expect(Probability).toBe(DistributionProbability)
    expectTypeOf(Probability.make).returns.toEqualTypeOf<DistributionProbability>()
  })
})
