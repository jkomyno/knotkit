import { InvalidInputError, ParseError } from '@knotkit/errors'

/** Every caller-state error code emitted by {@link HashInvalidInputError}. */
export const HASH_INVALID_INPUT_ERROR_CODES = [
  'INVALID_BYTES',
  'INVALID_STRING',
  'INVALID_UINT32',
  'INVALID_UINT64',
  'INVALID_SEED',
  'INVALID_CHUNK',
  'INVALID_OUTPUT',
  'INVALID_DIGEST',
  'INPUT_TOO_LONG',
  'STATE_FINALIZED',
] as const

/** Every serialized-identity error code emitted by {@link HashParseError}. */
export const HASH_PARSE_ERROR_CODES = ['INVALID_SHAPE', 'UNKNOWN_KIND', 'UNSUPPORTED_VERSION', 'INVALID_SEED'] as const

export type HashInvalidInputErrorCode = (typeof HASH_INVALID_INPUT_ERROR_CODES)[number]
export type HashParseErrorCode = (typeof HASH_PARSE_ERROR_CODES)[number]
export type HashErrorCode = HashInvalidInputErrorCode | HashParseErrorCode

/** Every error code emitted by `@knotkit/hash`, in stable category order. */
export const HASH_ERROR_CODES: readonly HashErrorCode[] = [
  ...new Set([...HASH_INVALID_INPUT_ERROR_CODES, ...HASH_PARSE_ERROR_CODES]),
]

/** Thrown when a caller supplies an invalid hash input or state transition. */
export class HashInvalidInputError extends InvalidInputError<HashInvalidInputErrorCode> {
  readonly packageName = '@knotkit/hash' as const
}

/** Thrown when a serialized hash identity is malformed or unsupported. */
export class HashParseError extends ParseError<HashParseErrorCode> {
  readonly packageName = '@knotkit/hash' as const
}
