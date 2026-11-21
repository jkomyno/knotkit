import { InvalidInputError, ParseError } from 'knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `knotkit/heap`'s public API.
 *
 * The list spans both throwing classes: {@link HeapInvalidInputError} for
 * caller-state failures (`EMPTY`, `INVALID_ARITY`, `DUPLICATE_VALUE`,
 * `VALUE_NOT_FOUND`, `FOREIGN_STRUCTURE`) and {@link HeapParseError} for
 * payload failures (`INVALID_SHAPE`, `UNSUPPORTED_SCHEMA_VERSION`,
 * `UNKNOWN_KIND`, `MISSING_NODES`, `MISSING_ENTRIES`,
 * `HEAP_INVARIANT_VIOLATION`, `INVALID_ELEMENT`, `INVALID_KEY`,
 * `INVALID_VALUE`). `INVALID_ARITY`, `DUPLICATE_VALUE`, and
 * `INVALID_CODEC_RESULT` appear in both classes — rejected at factory or
 * serialize time as invalid input, and rejected at deserialize time as
 * malformed payloads — because the codes are scoped to the package, not to
 * one class. `MISSING_ELEMENT_CODEC` is invalid input in both directions:
 * an absent codec is a caller contract violation, never a property of the
 * bytes being decoded.
 */
export const HEAP_INVALID_INPUT_ERROR_CODES = [
  'EMPTY',
  'INVALID_ARITY',
  'INVALID_CAPACITY',
  'INVALID_VALUE',
  'DUPLICATE_VALUE',
  'VALUE_NOT_FOUND',
  'FOREIGN_STRUCTURE',
  'MISSING_ELEMENT_CODEC',
  'INVALID_CODEC_RESULT',
  'NON_INJECTIVE_CODEC',
  'SERIALIZATION_LIMIT_EXCEEDED',
] as const

/** Codes carried specifically by {@link HeapParseError}. */
export const HEAP_PARSE_ERROR_CODES = [
  'INVALID_SHAPE',
  'UNSUPPORTED_SCHEMA_VERSION',
  'UNKNOWN_KIND',
  'INVALID_ARITY',
  'DUPLICATE_VALUE',
  'MISSING_NODES',
  'MISSING_ENTRIES',
  'HEAP_INVARIANT_VIOLATION',
  'INVALID_ELEMENT',
  'INVALID_KEY',
  'INVALID_VALUE',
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
] as const

export type HeapInvalidInputErrorCode = (typeof HEAP_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `knotkit/heap`. */
export type HeapParseErrorCode = (typeof HEAP_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/heap`. */
export type HeapErrorCode = HeapInvalidInputErrorCode | HeapParseErrorCode

/** Every code emitted by `knotkit/heap`, in stable category order. */
export const HEAP_ERROR_CODES: readonly HeapErrorCode[] = [
  ...new Set([...HEAP_INVALID_INPUT_ERROR_CODES, ...HEAP_PARSE_ERROR_CODES]),
]

/** Thrown when a caller misuses a live structure: popping or peeking an empty one, pushing a duplicate priority-queue value, or passing an object this package did not produce. */
export class HeapInvalidInputError extends InvalidInputError<HeapInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/heap' as const
}

/** Thrown when decoding a serialized heap or priority queue that is malformed or fails validation. */
export class HeapParseError extends ParseError<HeapParseErrorCode> {
  readonly moduleName = 'knotkit/heap' as const
}
