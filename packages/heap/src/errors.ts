import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/heap`'s public API.
 *
 * The list spans both throwing classes: {@link HeapInvalidInputError} for
 * caller-state failures (`EMPTY`, `INVALID_ARITY`, `DUPLICATE_VALUE`,
 * `VALUE_NOT_FOUND`, `FOREIGN_STRUCTURE`) and {@link HeapParseError} for
 * payload failures (`INVALID_SHAPE`, `UNKNOWN_KIND`, `MISSING_NODES`,
 * `MISSING_ENTRIES`, `HEAP_INVARIANT_VIOLATION`, `INVALID_ELEMENT`,
 * `INVALID_KEY`, `INVALID_VALUE`). `INVALID_ARITY` and `DUPLICATE_VALUE`
 * appear in both classes — rejected at factory time as invalid input, and
 * rejected at deserialize time as malformed payloads — because the codes are
 * scoped to the package, not to one class.
 */
export const HEAP_ERROR_CODES = [
  'EMPTY',
  'INVALID_ARITY',
  'DUPLICATE_VALUE',
  'VALUE_NOT_FOUND',
  'FOREIGN_STRUCTURE',
  'INVALID_SHAPE',
  'UNKNOWN_KIND',
  'MISSING_NODES',
  'MISSING_ENTRIES',
  'HEAP_INVARIANT_VIOLATION',
  'INVALID_ELEMENT',
  'INVALID_KEY',
  'INVALID_VALUE',
] as const

/** A machine-readable error code emitted by `@knotkit/heap`, derived from {@link HEAP_ERROR_CODES}. */
export type HeapErrorCode = (typeof HEAP_ERROR_CODES)[number]

/** Thrown when a caller misuses a live structure: popping or peeking an empty one, pushing a duplicate priority-queue value, or passing an object this package did not produce. */
export class HeapInvalidInputError extends InvalidInputError<HeapErrorCode> {}

/** Thrown when decoding a serialized heap or priority queue that is malformed or fails validation. */
export class HeapParseError extends ParseError<HeapErrorCode> {}
