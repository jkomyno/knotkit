import { InvalidInputError, ParseError } from 'knotkit/errors'

/** Every caller-contract error code emitted by {@link KeyEncodingInvalidInputError}. */
export const KEY_ENCODING_INVALID_INPUT_ERROR_CODES = ['INVALID_KEY_VALUE', 'INVALID_OFFSET'] as const

/** Every decode error code emitted by {@link KeyEncodingParseError}. */
export const KEY_ENCODING_PARSE_ERROR_CODES = [
  'TRUNCATED_KEY',
  'INVALID_ESCAPE_SEQUENCE',
  'UNKNOWN_PART_TAG',
  'INVALID_UTF8',
  'NON_CANONICAL_FLOAT64',
  'TRAILING_BYTES',
] as const

/** A machine-readable caller-contract code emitted by `knotkit/key-encoding`. */
export type KeyEncodingInvalidInputErrorCode = (typeof KEY_ENCODING_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable decode code emitted by `knotkit/key-encoding`. */
export type KeyEncodingParseErrorCode = (typeof KEY_ENCODING_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/key-encoding`. */
export type KeyEncodingErrorCode = KeyEncodingInvalidInputErrorCode | KeyEncodingParseErrorCode

/** Every error code emitted by `knotkit/key-encoding`, in stable category order. */
export const KEY_ENCODING_ERROR_CODES: readonly [
  ...typeof KEY_ENCODING_INVALID_INPUT_ERROR_CODES,
  ...typeof KEY_ENCODING_PARSE_ERROR_CODES,
] = [...KEY_ENCODING_INVALID_INPUT_ERROR_CODES, ...KEY_ENCODING_PARSE_ERROR_CODES] as const

/** Thrown when a caller passes a value or offset outside a codec's domain. */
export class KeyEncodingInvalidInputError extends InvalidInputError<KeyEncodingInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/key-encoding' as const
}

/** Thrown when bytes handed to a decoder are not an encoding this module produces. */
export class KeyEncodingParseError extends ParseError<KeyEncodingParseErrorCode> {
  readonly moduleName = 'knotkit/key-encoding' as const
}
