import { Probability as DistributionProbability, uniformDistribution } from '@knotkit/distribution'
import {
  HYPOTHESIS_TEST_ERROR_CODES,
  HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES,
  HypothesisTestInvalidInputError,
  Probability,
  kolmogorovSmirnovTest,
} from 'src'

describe('HypothesisTestInvalidInputError', () => {
  it('reports a code and package name', () => {
    const error = new HypothesisTestInvalidInputError('EMPTY_SAMPLE', 'A sample is empty')
    expect(error).toMatchObject({
      packageName: '@knotkit/hypothesis-test',
      _tag: 'InvalidInputError',
      code: 'EMPTY_SAMPLE',
    })
    expect(HYPOTHESIS_TEST_ERROR_CODES).toEqual(HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES)
  })

  it('rejects an array-like sample whose length cannot describe a sample', () => {
    const law = uniformDistribution({ lowerBound: 0, upperBound: 1 })
    expect(() => kolmogorovSmirnovTest({ length: NaN }, law)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/hypothesis-test', code: 'EMPTY_SAMPLE' }),
    )
  })
})

describe('Probability', () => {
  it('re-exports the original constructor', () => {
    expect(Probability).toBe(DistributionProbability)
    expectTypeOf(Probability.make).returns.toEqualTypeOf<DistributionProbability>()
  })
})
