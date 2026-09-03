import { InvalidInputError, ParseError } from '@knotkit/errors'

/** Every live-structure error code emitted by {@link ScalarSketchInvalidInputError}. */
export const SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES = [
  'INVALID_PROBABILITY',
  'INVALID_DIMENSION',
  'INVALID_PRECISION',
  'INVALID_SIGNATURE_SIZE',
  'STATE_TOO_LARGE',
  'FOREIGN_STRUCTURE',
  'WRONG_FAMILY',
  'INCOMPATIBLE_SKETCH',
  'INVALID_REDUCTION',
  'INVALID_WEIGHT',
  'CAPACITY_EXCEEDED',
  'COUNTER_OVERFLOW',
] as const

/** Every persistence-envelope error code emitted by {@link ScalarSketchParseError}. */
export const SCALAR_SKETCH_PARSE_ERROR_CODES = [
  'INVALID_SHAPE',
  'INVALID_ENVELOPE',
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
  'UNKNOWN_KIND',
  'UNKNOWN_SCALAR_KIND',
  'UNSUPPORTED_WIRE_VERSION',
  'UNSUPPORTED_PRODUCER_VERSION',
  'UNSUPPORTED_SCHEDULE',
  'INVALID_STATE',
  'STATE_TOO_LARGE',
] as const

export type ScalarSketchInvalidInputErrorCode = (typeof SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES)[number]
export type ScalarSketchParseErrorCode = (typeof SCALAR_SKETCH_PARSE_ERROR_CODES)[number]
export type ScalarSketchErrorCode = ScalarSketchInvalidInputErrorCode | ScalarSketchParseErrorCode

/** Every code emitted by `@knotkit/scalar-sketch`, in stable category order. */
export const SCALAR_SKETCH_ERROR_CODES: readonly ScalarSketchErrorCode[] = [
  ...new Set([...SCALAR_SKETCH_INVALID_INPUT_ERROR_CODES, ...SCALAR_SKETCH_PARSE_ERROR_CODES]),
]

/** Thrown for invalid options, foreign sketches, incompatibility, capacity, or arithmetic failure. */
export class ScalarSketchInvalidInputError extends InvalidInputError<ScalarSketchInvalidInputErrorCode> {
  readonly packageName = '@knotkit/scalar-sketch' as const
}

/** Thrown when a scalar-sketch persistence envelope or family state is invalid. */
export class ScalarSketchParseError extends ParseError<ScalarSketchParseErrorCode> {
  readonly packageName = '@knotkit/scalar-sketch' as const
}
