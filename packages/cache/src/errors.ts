import { InvalidInputError } from '@knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `@knotkit/cache`. */
export const CACHE_INVALID_INPUT_ERROR_CODES = [
  'INVALID_CAPACITY',
  'INVALID_WEIGHT',
  'ENTRY_TOO_HEAVY',
  'INVALID_VALUE',
  'INVALID_TIME_TO_LIVE',
  'MISSING_CLOCK',
  'INVALID_CLOCK_READING',
  'INVALID_VICTIM',
  'REENTRANT_POLICY',
] as const

/** Every machine-readable error code emitted by `@knotkit/cache`. */
export const CACHE_ERROR_CODES: typeof CACHE_INVALID_INPUT_ERROR_CODES = CACHE_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `@knotkit/cache`. */
export type CacheInvalidInputErrorCode = (typeof CACHE_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/cache`. */
export type CacheErrorCode = CacheInvalidInputErrorCode

/**
 * Thrown when a cache is constructed with options that cannot bound it, when
 * a write or clock reading violates the cache's contract, or when a custom
 * eviction policy names a victim the cache cannot evict or calls back into
 * its own cache.
 */
export class CacheInvalidInputError extends InvalidInputError<CacheInvalidInputErrorCode> {
  readonly packageName = '@knotkit/cache' as const
}
