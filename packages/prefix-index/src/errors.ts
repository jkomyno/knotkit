import { InvalidInputError } from 'knotkit/errors'

const invalidInputCodes = ['INVALID_LIMIT'] as const

/** Codes for invalid prefix enumeration limits. */
export const PREFIX_INDEX_INVALID_INPUT_ERROR_CODES: Readonly<typeof invalidInputCodes> =
  Object.freeze(invalidInputCodes)

export type PrefixIndexInvalidInputErrorCode = (typeof invalidInputCodes)[number]

/** All error codes emitted by `knotkit/prefix-index`. */
export const PREFIX_INDEX_ERROR_CODES: readonly PrefixIndexInvalidInputErrorCode[] = Object.freeze([
  ...PREFIX_INDEX_INVALID_INPUT_ERROR_CODES,
])

export type PrefixIndexErrorCode = (typeof PREFIX_INDEX_ERROR_CODES)[number]

/** A prefix enumeration limit is outside the nonnegative safe integers. */
export class PrefixIndexInvalidInputError extends InvalidInputError<PrefixIndexInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/prefix-index' as const
}
