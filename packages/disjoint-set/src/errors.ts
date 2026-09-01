import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/disjoint-set`'s public API.
 */
export const DISJOINT_SET_INVALID_INPUT_ERROR_CODES = [
  'ELEMENT_NOT_FOUND',
  'ELEMENT_ALREADY_REGISTERED',
  'SIZE_OUT_OF_RANGE',
  'MAX_SIZE_EXCEEDED',
  'MISSING_ELEMENT_CODEC',
  'INVALID_CODEC_RESULT',
  'NON_INJECTIVE_CODEC',
  'SERIALIZATION_LIMIT_EXCEEDED',
] as const

/** Codes carried specifically by {@link DisjointSetParseError}. */
export const DISJOINT_SET_PARSE_ERROR_CODES = [
  'INVALID_SHAPE',
  'UNSUPPORTED_SCHEMA_VERSION',
  'UNKNOWN_KIND',
  'MISSING_ELEMENTS',
  'INVALID_LABELS',
  'INVALID_INDEXED_ELEMENT',
  'INVALID_ELEMENT',
  'ELEMENTS_LABELS_LENGTH_MISMATCH',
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
  'INVALID_PACKAGE_HEADER',
  'MISSING_ELEMENT_CODEC',
  'DUPLICATE_ELEMENT',
] as const

export type DisjointSetInvalidInputErrorCode = (typeof DISJOINT_SET_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/disjoint-set`. */
export type DisjointSetParseErrorCode = (typeof DISJOINT_SET_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/disjoint-set`. */
export type DisjointSetErrorCode = DisjointSetInvalidInputErrorCode | DisjointSetParseErrorCode

/** Every code emitted by `@knotkit/disjoint-set`, in stable category order. */
export const DISJOINT_SET_ERROR_CODES: readonly DisjointSetErrorCode[] = [
  ...new Set([...DISJOINT_SET_INVALID_INPUT_ERROR_CODES, ...DISJOINT_SET_PARSE_ERROR_CODES]),
]

/** Thrown when decoding a `SerializedDisjointSet` that is malformed or fails validation. */
export class DisjointSetParseError extends ParseError<DisjointSetParseErrorCode> {
  readonly packageName = '@knotkit/disjoint-set' as const
}

/** Thrown when a caller passes an element or size that violates a `DisjointSet`'s public contract. */
export class DisjointSetInvalidInputError extends InvalidInputError<DisjointSetInvalidInputErrorCode> {
  readonly packageName = '@knotkit/disjoint-set' as const
}
