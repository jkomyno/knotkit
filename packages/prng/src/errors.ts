import { InvalidInputError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable input errors emitted by
 * `@knotkit/prng`.
 *
 * `INVALID_BOUND` marks a sampling bound outside the range a 32-bit draw can
 * serve, `INVALID_SOURCE_VALUE` an injected random source returning a value
 * outside `[0, 1)`, and `INVALID_STATE` a generator receiving a forbidden
 * initial state.
 */
export const PRNG_INVALID_INPUT_ERROR_CODES = ['INVALID_BOUND', 'INVALID_SOURCE_VALUE', 'INVALID_STATE'] as const

/** Every machine-readable error code emitted by `@knotkit/prng`. */
export const PRNG_ERROR_CODES: typeof PRNG_INVALID_INPUT_ERROR_CODES = PRNG_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `@knotkit/prng`. */
export type PrngInvalidInputErrorCode = (typeof PRNG_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/prng`. */
export type PrngErrorCode = PrngInvalidInputErrorCode

/** Thrown when a PRNG operation receives an invalid bound, source value, or generator state. */
export class PrngInvalidInputError extends InvalidInputError<PrngInvalidInputErrorCode> {
  readonly packageName = '@knotkit/prng' as const
}
