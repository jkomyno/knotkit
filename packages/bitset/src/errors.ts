import { InvalidInputError, ParseError } from '@knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `@knotkit/bitset`. */
export const BITSET_INVALID_INPUT_ERROR_CODES = [
  'INVALID_ID',
  'INVALID_RANGE',
  'INVALID_INDEX',
  'FOREIGN_BITSET',
  'INVALID_OPERAND',
  'MAX_CAPACITY_EXCEEDED',
  'MODIFIED_DURING_ITERATION',
  'SERIALIZATION_LIMIT_EXCEEDED',
] as const

/** Codes carried specifically by {@link BitsetParseError}. */
export const BITSET_PARSE_ERROR_CODES = [
  'INVALID_PACKAGE_HEADER',
  'UNKNOWN_KIND',
  'INVALID_ID_SEQUENCE',
  'CARDINALITY_MISMATCH',
  'INVALID_MAGIC',
  'UNSUPPORTED_ENVELOPE_VERSION',
  'UNSUPPORTED_PAYLOAD_VERSION',
  'INVALID_SECTION_GEOMETRY',
  'NONZERO_PADDING',
  'MISALIGNED_SECTION',
  'TRUNCATED_PAYLOAD',
  'INVALID_CODEC_RESULT',
  'DECODE_BUDGET_EXCEEDED',
  'UNSTABLE_BUFFER',
  'WRONG_FORMAT',
  'INTEGRITY_MISMATCH',
] as const

/** A machine-readable invalid-input code emitted by `@knotkit/bitset`. */
export type BitsetInvalidInputErrorCode = (typeof BITSET_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/bitset`. */
export type BitsetParseErrorCode = (typeof BITSET_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/bitset`. */
export type BitsetErrorCode = BitsetInvalidInputErrorCode | BitsetParseErrorCode

/** Every code emitted by `@knotkit/bitset`, in stable category order. */
export const BITSET_ERROR_CODES: readonly BitsetErrorCode[] = [
  ...new Set([...BITSET_INVALID_INPUT_ERROR_CODES, ...BITSET_PARSE_ERROR_CODES]),
]

/**
 * Thrown when a caller passes a value outside the id domain to a member that
 * validates, a range whose start is past its end, a position a bitset cannot
 * read, an object the package did not produce where only its own bitset will do,
 * or a comparison operand that is not a set-like.
 */
export class BitsetInvalidInputError extends InvalidInputError<BitsetInvalidInputErrorCode> {
  readonly packageName = '@knotkit/bitset' as const
}

/** Thrown when decoding a `serializeBitset` artifact that is malformed or internally inconsistent. */
export class BitsetParseError extends ParseError<BitsetParseErrorCode> {
  readonly packageName = '@knotkit/bitset' as const
}
