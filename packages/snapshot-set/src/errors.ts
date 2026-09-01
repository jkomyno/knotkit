import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/snapshot-set`'s public API.
 */
export const SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES = [
  'FOREIGN_SNAPSHOT_SET',
  'SNAPSHOT_ID_NOT_MINTED',
  'MISSING_ELEMENT_CODEC',
  'INVALID_CODEC_RESULT',
  'NON_INJECTIVE_CODEC',
  'SERIALIZATION_LIMIT_EXCEEDED',
] as const

/** Codes carried specifically by {@link SnapshotSetParseError}. */
export const SNAPSHOT_SET_PARSE_ERROR_CODES = [
  'INVALID_SHAPE',
  'UNSUPPORTED_SCHEMA_VERSION',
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
  'MISSING_ELEMENT_CODEC',
] as const

export type SnapshotSetInvalidInputErrorCode = (typeof SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/snapshot-set`. */
export type SnapshotSetParseErrorCode = (typeof SNAPSHOT_SET_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/snapshot-set`. */
export type SnapshotSetErrorCode = SnapshotSetInvalidInputErrorCode | SnapshotSetParseErrorCode

/** Every code emitted by `@knotkit/snapshot-set`, in stable category order. */
export const SNAPSHOT_SET_ERROR_CODES: readonly SnapshotSetErrorCode[] = [
  ...new Set([...SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES, ...SNAPSHOT_SET_PARSE_ERROR_CODES]),
]

/** Thrown when decoding a `SerializedSnapshotSet` that is malformed or fails validation. */
export class SnapshotSetParseError extends ParseError<SnapshotSetParseErrorCode> {
  readonly packageName = '@knotkit/snapshot-set' as const
}

/** Thrown when a caller passes a snapshot id `createSnapshot()` never minted, or a `SnapshotSet` this module never produced. */
export class SnapshotSetInvalidInputError extends InvalidInputError<SnapshotSetInvalidInputErrorCode> {
  readonly packageName = '@knotkit/snapshot-set' as const
}
