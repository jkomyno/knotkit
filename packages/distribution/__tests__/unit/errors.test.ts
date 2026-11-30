import { describe, expect, it } from 'bun:test'
import {
  DISTRIBUTION_ERROR_CODES,
  DISTRIBUTION_INVALID_INPUT_ERROR_CODES,
  DistributionInvalidInputError,
  Probability,
} from '../../src'

describe('DistributionInvalidInputError', () => {
  it('is the exported class for probability input errors', () => {
    expect(() => Probability.make(-1)).toThrowError(DistributionInvalidInputError)
    expect(DISTRIBUTION_ERROR_CODES).toEqual(DISTRIBUTION_INVALID_INPUT_ERROR_CODES)
  })
})
