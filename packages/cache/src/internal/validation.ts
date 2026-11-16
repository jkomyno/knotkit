import type { CacheOptions, Clock } from '../cache'
import { CacheInvalidInputError } from '../errors'

/** A validated {@link CacheOptions} record, with expiry present only as a pair. */
export interface ResolvedCacheOptions<K, V> {
  readonly capacity: number
  readonly weigh: ((key: K, value: V) => number) | undefined
  readonly expiry: { readonly timeToLive: number; readonly clock: Clock } | undefined
}

/**
 * Validate a cache's options once, at construction.
 *
 * Without `weigh`, capacity counts entries and must be a positive safe
 * integer; with it, capacity bounds a total weight and may be any positive
 * finite number. A clock given without `timeToLive` is accepted and unused.
 */
export function resolveCacheOptions<K, V>(options: CacheOptions<K, V>): ResolvedCacheOptions<K, V> {
  const { capacity, weigh, timeToLive, clock } = options

  if (weigh === undefined) {
    if (!Number.isSafeInteger(capacity) || capacity <= 0) {
      throw new CacheInvalidInputError(
        'INVALID_CAPACITY',
        'capacity must be a positive safe integer when entries are not weighed',
      )
    }
  } else if (!Number.isFinite(capacity) || capacity <= 0) {
    throw new CacheInvalidInputError('INVALID_CAPACITY', 'capacity must be a positive finite number')
  }

  if (timeToLive === undefined) {
    return { capacity, weigh, expiry: undefined }
  }

  if (clock === undefined) {
    throw new CacheInvalidInputError('MISSING_CLOCK', 'timeToLive requires a clock to measure it against')
  }

  if (!Number.isFinite(timeToLive) || timeToLive <= 0) {
    throw new CacheInvalidInputError('INVALID_TIME_TO_LIVE', 'timeToLive must be a positive finite number')
  }

  return { capacity, weigh, expiry: { timeToLive, clock } }
}

/** Reject `undefined` as a value, so a read returning `undefined` always means absent. */
export function assertValue<V>(value: V): V {
  if (value === undefined) {
    throw new CacheInvalidInputError(
      'INVALID_VALUE',
      'undefined cannot be stored; it is what a read of an absent key returns',
    )
  }

  return value
}

/**
 * Validate one entry's weight against the cache's capacity.
 *
 * Zero is rejected: it would let `size` grow without bound at bounded weight.
 */
export function assertEntryWeight(weight: number, capacity: number): number {
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new CacheInvalidInputError('INVALID_WEIGHT', 'weigh must return a positive finite number')
  }

  if (weight > capacity) {
    throw new CacheInvalidInputError(
      'ENTRY_TOO_HEAVY',
      `an entry weighing ${weight} cannot fit in capacity ${capacity}`,
    )
  }

  return weight
}

/**
 * Validate the key a custom eviction policy chose to evict, before anything
 * is removed. `slot` is the live slot holding that key, or 0 when the cache
 * does not hold it; `protect` is the live slot of the key being set, or 0.
 */
export function assertVictimSlot(slot: number, protect: number): number {
  if (slot === 0) {
    throw new CacheInvalidInputError('INVALID_VICTIM', 'chooseVictim must return a key the cache holds')
  }

  if (slot === protect) {
    throw new CacheInvalidInputError('INVALID_VICTIM', 'chooseVictim must not return the key being set')
  }

  return slot
}

/** Reject a call into a cache made while one of its own policy callbacks runs. */
export function assertOutsidePolicyCallback(insideCallback: boolean): void {
  if (insideCallback) {
    throw new CacheInvalidInputError(
      'REENTRANT_POLICY',
      'an eviction policy callback cannot read or write the cache that called it',
    )
  }
}

/** Validate one reading of the injected clock. */
export function assertClockReading(reading: number): number {
  if (!Number.isFinite(reading)) {
    throw new CacheInvalidInputError('INVALID_CLOCK_READING', 'clock must return a finite number')
  }

  return reading
}
