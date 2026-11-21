import { InvalidInputError } from 'knotkit/errors'

/** The canonical, ordered list of input error codes emitted by `knotkit/distribution`. */
export const DISTRIBUTION_INVALID_INPUT_ERROR_CODES = [
  'INVALID_PARAMETER',
  'INVALID_ARGUMENT',
  'INVALID_PROBABILITY',
  'INVALID_MOMENT_ORDER',
  'INVALID_TABLE',
  'INVALID_CALLBACK_VALUE',
  'QUANTILE_NOT_BRACKETED',
  'INVALID_SAMPLE',
  'ZERO_VARIANCE',
] as const

/** Every machine-readable error code emitted by `knotkit/distribution`. */
export const DISTRIBUTION_ERROR_CODES: typeof DISTRIBUTION_INVALID_INPUT_ERROR_CODES =
  DISTRIBUTION_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `knotkit/distribution`. */
export type DistributionInvalidInputErrorCode = (typeof DISTRIBUTION_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/distribution`. */
export type DistributionErrorCode = DistributionInvalidInputErrorCode

/** Thrown when an input cannot describe or evaluate a distribution. */
export class DistributionInvalidInputError extends InvalidInputError<DistributionInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/distribution' as const
}
