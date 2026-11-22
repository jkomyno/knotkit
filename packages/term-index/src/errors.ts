import { InvalidInputError } from 'knotkit/errors'

const invalidInputCodes = ['INVALID_LIMIT', 'INVALID_TERMS', 'MAX_CAPACITY_EXCEEDED'] as const

/** Codes for invalid search limits, token lists, and packed storage capacity. */
export const TERM_INDEX_INVALID_INPUT_ERROR_CODES: Readonly<typeof invalidInputCodes> = Object.freeze(invalidInputCodes)

export type TermIndexInvalidInputErrorCode = (typeof invalidInputCodes)[number]

/** All error codes emitted by `knotkit/term-index`. */
export const TERM_INDEX_ERROR_CODES: readonly TermIndexInvalidInputErrorCode[] = Object.freeze([
  ...TERM_INDEX_INVALID_INPUT_ERROR_CODES,
])

export type TermIndexErrorCode = (typeof TERM_INDEX_ERROR_CODES)[number]

/** A token list or limit is invalid, or the corpus exceeds the index's capacity. */
export class TermIndexInvalidInputError extends InvalidInputError<TermIndexInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/term-index' as const
}
