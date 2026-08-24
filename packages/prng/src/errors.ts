import { InvalidInputError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/prng`.
 *
 * All codes belong to {@link PrngInvalidInputError}: `INVALID_BOUND` when a
 * sampling bound falls outside the range a 32-bit draw can serve,
 * `INVALID_SOURCE_VALUE` when an injected random source returns a value
 * outside `[0, 1)`, and `INVALID_STATE` when a generator receives a forbidden
 * initial state.
 */
export const PRNG_ERROR_CODES = ['INVALID_BOUND', 'INVALID_SOURCE_VALUE', 'INVALID_STATE'] as const

/** Codes carried specifically by {@link PrngInvalidInputError}. */
export const PRNG_INVALID_INPUT_ERROR_CODES: typeof PRNG_ERROR_CODES = PRNG_ERROR_CODES

/** A machine-readable error code emitted by `@knotkit/prng`, derived from {@link PRNG_ERROR_CODES}. */
export type PrngErrorCode = (typeof PRNG_ERROR_CODES)[number]

/** A machine-readable invalid-input code emitted by `@knotkit/prng`. */
export type PrngInvalidInputErrorCode = (typeof PRNG_INVALID_INPUT_ERROR_CODES)[number]

/** Thrown when a PRNG operation receives an invalid bound, source value, or generator state. */
export class PrngInvalidInputError extends InvalidInputError<PrngInvalidInputErrorCode> {
  readonly packageName = '@knotkit/prng' as const
}
