import { InvalidInputError } from '@knotkit/errors'

/** The canonical invalid-input codes emitted by the speculative decoding problem. */
export const SPECULATIVE_DECODING_INVALID_INPUT_ERROR_CODES = [
  'INVALID_OPTIONS',
  'INVALID_TOKEN_ID',
  'INVALID_PROBABILITY_ROW',
  'INVALID_SOURCE_VALUE',
  'INVALID_RESIDUAL',
  'INVALID_TRACE',
  'INVALID_MEASUREMENT',
] as const

/** Every machine-readable error code emitted by the speculative decoding problem. */
export const SPECULATIVE_DECODING_ERROR_CODES: typeof SPECULATIVE_DECODING_INVALID_INPUT_ERROR_CODES =
  SPECULATIVE_DECODING_INVALID_INPUT_ERROR_CODES

export type SpeculativeDecodingInvalidInputErrorCode = (typeof SPECULATIVE_DECODING_INVALID_INPUT_ERROR_CODES)[number]
export type SpeculativeDecodingErrorCode = SpeculativeDecodingInvalidInputErrorCode

/** Thrown when sampling inputs or recorded study inputs violate their contract. */
export class SpeculativeDecodingInvalidInputError extends InvalidInputError<SpeculativeDecodingInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-speculative-decoding' as const
}
