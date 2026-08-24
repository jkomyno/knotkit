import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/disjoint-set`'s public API.
 */
export const DISJOINT_SET_ERROR_CODES = [
  'INVALID_SHAPE',
  'UNKNOWN_KIND',
  'MISSING_ELEMENTS',
  'INVALID_LABELS',
  'INVALID_INDEXED_ELEMENT',
  'INVALID_ELEMENT',
  'ELEMENTS_LABELS_LENGTH_MISMATCH',
  'ELEMENT_NOT_FOUND',
  'ELEMENT_ALREADY_REGISTERED',
  'SIZE_OUT_OF_RANGE',
  'MAX_SIZE_EXCEEDED',
  'NON_SEQUENTIAL_APPEND',
] as const

/** A machine-readable error code emitted by `@knotkit/disjoint-set`, derived from {@link DISJOINT_SET_ERROR_CODES}. */
export type DisjointSetErrorCode = (typeof DISJOINT_SET_ERROR_CODES)[number]

/** Thrown when decoding a `SerializedDisjointSet` that is malformed or fails validation. */
export class DisjointSetParseError extends ParseError<DisjointSetErrorCode> {
  readonly packageName = '@knotkit/disjoint-set' as const
}

/** Thrown when a caller passes an element or size that violates a `DisjointSet`'s public contract. */
export class DisjointSetInvalidInputError extends InvalidInputError<DisjointSetErrorCode> {
  readonly packageName = '@knotkit/disjoint-set' as const
}
