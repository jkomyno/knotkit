import { InvalidInputError } from '@knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `@knotkit/sampling`. */
export const SAMPLING_INVALID_INPUT_ERROR_CODES = [
  'INVALID_POPULATION_SIZE',
  'INVALID_SAMPLE_SIZE',
  'INVALID_RANGE',
  'INVALID_GAP',
  'INVALID_WEIGHT',
  'INVALID_LOG_WEIGHT',
  'ZERO_TOTAL_WEIGHT',
  'INSUFFICIENT_POSITIVE_WEIGHT',
  'INVALID_CAPACITY',
  'STREAM_LIMIT_EXCEEDED',
] as const

/** Every machine-readable error code emitted by `@knotkit/sampling`. */
export const SAMPLING_ERROR_CODES: typeof SAMPLING_INVALID_INPUT_ERROR_CODES = SAMPLING_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `@knotkit/sampling`. */
export type SamplingInvalidInputErrorCode = (typeof SAMPLING_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/sampling`. */
export type SamplingErrorCode = SamplingInvalidInputErrorCode

/** Thrown when sampling inputs cannot describe the requested distribution. */
export class SamplingInvalidInputError extends InvalidInputError<SamplingInvalidInputErrorCode> {
  readonly packageName = '@knotkit/sampling' as const
}
