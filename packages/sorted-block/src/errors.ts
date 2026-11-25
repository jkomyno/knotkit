import { InvalidInputError, ParseError } from 'knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `knotkit/sorted-block`. */
export const SORTED_BLOCK_INVALID_INPUT_ERROR_CODES = [
  'INVALID_RESTART_INTERVAL',
  'INVALID_ENTRY',
  'INVALID_KEY',
  'UNSORTED_KEY',
  'DUPLICATE_KEY',
  'INVALID_RANGE',
  'MAX_CAPACITY_EXCEEDED',
  'FOREIGN_SORTED_BLOCK',
] as const

/** Codes carried specifically by {@link SortedBlockParseError}. */
export const SORTED_BLOCK_PARSE_ERROR_CODES = [
  'INVALID_PACKAGE_HEADER',
  'UNKNOWN_KIND',
  'CORRUPT_BLOCK_PAYLOAD',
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

/** A machine-readable invalid-input code emitted by `knotkit/sorted-block`. */
export type SortedBlockInvalidInputErrorCode = (typeof SORTED_BLOCK_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `knotkit/sorted-block`. */
export type SortedBlockParseErrorCode = (typeof SORTED_BLOCK_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/sorted-block`. */
export type SortedBlockErrorCode = SortedBlockInvalidInputErrorCode | SortedBlockParseErrorCode

/** Every code emitted by `knotkit/sorted-block`, in stable category order. */
export const SORTED_BLOCK_ERROR_CODES: readonly SortedBlockErrorCode[] = [
  ...new Set([...SORTED_BLOCK_INVALID_INPUT_ERROR_CODES, ...SORTED_BLOCK_PARSE_ERROR_CODES]),
]

/**
 * Thrown when a caller passes a restart interval that is not a positive safe integer, an entry or key that is not
 * bytes, entries out of strictly ascending byte order, a range whose end sorts before its start, more entries or
 * bytes than one block addresses, or an object this package did not produce to `serializeSortedBlock`.
 */
export class SortedBlockInvalidInputError extends InvalidInputError<SortedBlockInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/sorted-block' as const
}

/** Thrown when decoding a `serializeSortedBlock` artifact that is malformed or internally inconsistent. */
export class SortedBlockParseError extends ParseError<SortedBlockParseErrorCode> {
  readonly moduleName = 'knotkit/sorted-block' as const
}
