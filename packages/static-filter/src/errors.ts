import { InvalidInputError, ParseError } from 'knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `knotkit/static-filter`. */
export const STATIC_FILTER_INVALID_INPUT_ERROR_CODES = [
  'INVALID_KEYS',
  'INVALID_KEY',
  'INVALID_SEED',
  'CONSTRUCTION_FAILED',
  'MAX_CAPACITY_EXCEEDED',
  'FOREIGN_STATIC_FILTER',
] as const

/** Codes carried specifically by {@link StaticFilterParseError}. */
export const STATIC_FILTER_PARSE_ERROR_CODES = [
  'INVALID_PACKAGE_HEADER',
  'UNKNOWN_KIND',
  'CORRUPT_FILTER_PAYLOAD',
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

/** A machine-readable invalid-input code emitted by `knotkit/static-filter`. */
export type StaticFilterInvalidInputErrorCode = (typeof STATIC_FILTER_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `knotkit/static-filter`. */
export type StaticFilterParseErrorCode = (typeof STATIC_FILTER_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/static-filter`. */
export type StaticFilterErrorCode = StaticFilterInvalidInputErrorCode | StaticFilterParseErrorCode

/** Every code emitted by `knotkit/static-filter`, in stable category order. */
export const STATIC_FILTER_ERROR_CODES: readonly StaticFilterErrorCode[] = [
  ...new Set([...STATIC_FILTER_INVALID_INPUT_ERROR_CODES, ...STATIC_FILTER_PARSE_ERROR_CODES]),
]

/**
 * Thrown when a caller passes keys that are not an iterable of `Uint8Array`, a probe that is not a `Uint8Array`, a
 * seed that is not an unsigned 64-bit `bigint`, more keys than one filter addresses, a key set no construction attempt
 * could place, or an object this package did not produce to `serializeStaticFilter`.
 */
export class StaticFilterInvalidInputError extends InvalidInputError<StaticFilterInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/static-filter' as const
}

/** Thrown when decoding a `serializeStaticFilter` artifact that is malformed or internally inconsistent. */
export class StaticFilterParseError extends ParseError<StaticFilterParseErrorCode> {
  readonly moduleName = 'knotkit/static-filter' as const
}
