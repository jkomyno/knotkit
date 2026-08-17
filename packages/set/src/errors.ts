import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/set`'s public API.
 */
export const SET_ERROR_CODES = [
  'INVALID_SHAPE',
  'UNKNOWN_KIND',
  'MISSING_VALUES',
  'MISSING_HISTORY',
  'VALUES_HISTORY_LENGTH_MISMATCH',
  'INVALID_SNAPSHOTS',
  'INVALID_VERSION',
  'INVALID_HISTORY_ENTRY',
  'EMPTY_HISTORY_ENTRY',
  'HISTORY_NOT_STRICTLY_INCREASING',
  'HISTORY_EXCEEDS_VERSION',
  'HISTORY_ORDER_VIOLATION',
  'SNAPSHOT_EXCEEDS_VERSION',
  'DUPLICATE_VALUE',
  'INVALID_ELEMENT',
  'FOREIGN_SNAPSHOT_SET',
  'SNAPSHOT_ID_NOT_MINTED',
] as const

/** A machine-readable error code emitted by `@knotkit/set`, derived from {@link SET_ERROR_CODES}. */
export type SetErrorCode = (typeof SET_ERROR_CODES)[number]

/** Thrown when decoding a `SerializedSnapshotSet` that is malformed or fails validation. */
export class SnapshotSetParseError extends ParseError<SetErrorCode> {}

/** Thrown when a caller passes a snapshot id `snapshot()` never minted, or a `SnapshotSet` this module never produced. */
export class SnapshotSetInvalidInputError extends InvalidInputError<SetErrorCode> {}
