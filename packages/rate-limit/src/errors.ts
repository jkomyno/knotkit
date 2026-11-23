import { InvalidInputError } from 'knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `knotkit/rate-limit`. */
export const RATE_LIMIT_INVALID_INPUT_ERROR_CODES = [
  'INVALID_CAPACITY',
  'INVALID_WINDOW_DURATION',
  'INVALID_REFILL_AMOUNT',
  'INVALID_WEIGHT',
  'INVALID_MAX_KEY_COUNT',
  'INVALID_WHEN_FULL',
  'INVALID_CLOCK_READING',
  'PARAMETERS_TOO_LARGE',
] as const

/** Every machine-readable error code emitted by `knotkit/rate-limit`. */
export const RATE_LIMIT_ERROR_CODES: typeof RATE_LIMIT_INVALID_INPUT_ERROR_CODES = RATE_LIMIT_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `knotkit/rate-limit`. */
export type RateLimitInvalidInputErrorCode = (typeof RATE_LIMIT_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/rate-limit`. */
export type RateLimitErrorCode = RateLimitInvalidInputErrorCode

/**
 * Thrown when a rate limit is constructed with parameters it cannot honour
 * exactly, when a request carries a weight that is not a positive safe
 * integer, or when the injected clock returns a number that is not finite.
 */
export class RateLimitInvalidInputError extends InvalidInputError<RateLimitInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/rate-limit' as const
}
