import { InvalidInputError } from 'knotkit/errors'

export const HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES = [
  'EMPTY_SAMPLE',
  'NON_FINITE_SAMPLE',
  'INVALID_COUNT',
  'INVALID_PROBABILITIES',
  'LENGTH_MISMATCH',
  'TOO_FEW_CATEGORIES',
  'INVALID_TABLE',
  'SUCCESSES_EXCEED_TRIALS',
  'INVALID_DEGREES_OF_FREEDOM',
  'ZERO_TOTAL_COUNT',
  'INVALID_OPTION',
  'TOO_SMALL_SAMPLE',
  'TOO_FEW_GROUPS',
  'ZERO_VARIANCE',
] as const

export const HYPOTHESIS_TEST_ERROR_CODES: typeof HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES =
  HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES

export type HypothesisTestInvalidInputErrorCode = (typeof HYPOTHESIS_TEST_INVALID_INPUT_ERROR_CODES)[number]
export type HypothesisTestErrorCode = HypothesisTestInvalidInputErrorCode

/** An input that cannot describe a test supported by this package. */
export class HypothesisTestInvalidInputError extends InvalidInputError<HypothesisTestInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/hypothesis-test' as const
}
