import { InvalidInputError } from '@knotkit/errors'

const invalidInputCodes = ['MAX_CAPACITY_EXCEEDED'] as const

/** Codes for limits on record IDs, posting counts and storage allocations. */
export const INVERTED_INDEX_INVALID_INPUT_ERROR_CODES: Readonly<typeof invalidInputCodes> =
  Object.freeze(invalidInputCodes)

/** A machine-readable input error emitted by `@knotkit/inverted-index`. */
export type InvertedIndexInvalidInputErrorCode = (typeof invalidInputCodes)[number]

/** All error codes emitted by `@knotkit/inverted-index`. */
export const INVERTED_INDEX_ERROR_CODES: readonly InvertedIndexInvalidInputErrorCode[] = Object.freeze([
  ...INVERTED_INDEX_INVALID_INPUT_ERROR_CODES,
])

/** A machine-readable error code emitted by `@knotkit/inverted-index`. */
export type InvertedIndexErrorCode = (typeof INVERTED_INDEX_ERROR_CODES)[number]

/** Building the index exceeded the packed representation or the runtime's storage capacity. */
export class InvertedIndexInvalidInputError extends InvalidInputError<InvertedIndexInvalidInputErrorCode> {
  readonly packageName = '@knotkit/inverted-index' as const
}
