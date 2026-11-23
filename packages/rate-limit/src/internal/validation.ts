import { KEYED_TABLE_FULL_CHOICES, type KeyedTableFullChoice } from '../rate-limit'
import { type RateLimitInvalidInputErrorCode, RateLimitInvalidInputError } from '../errors'

/**
 * The largest intermediate product every kind here can form, as a multiple of
 * `capacity * windowDuration`: the sliding-window counter sums the decayed
 * previous window, the current window, and the weight being taken, which is
 * three times capacity over one window. Above `Number.MAX_SAFE_INTEGER` that
 * sum stops being exact, and an inexact comparison is the one thing a rate
 * limit cannot afford, so such a construction is rejected.
 */
const EXACT_PRODUCT_FACTOR = 3

/**
 * Reject a parameter that is not a positive safe integer, naming the argument
 * and the value the caller passed.
 */
function assertPositiveSafeInteger(value: number, code: RateLimitInvalidInputErrorCode, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RateLimitInvalidInputError(code, `${name} must be a positive safe integer, got ${value}`)
  }

  return value
}

/** Validate the weight one request spends. */
export function assertWeight(weight: number): number {
  return assertPositiveSafeInteger(weight, 'INVALID_WEIGHT', 'weight')
}

/** Validate the most weight one instant can admit from a fresh state. */
export function assertCapacity(capacity: number): number {
  return assertPositiveSafeInteger(capacity, 'INVALID_CAPACITY', 'capacity')
}

/** Validate the width of a kind's trailing window. */
export function assertWindowDuration(windowDuration: number): number {
  return assertPositiveSafeInteger(windowDuration, 'INVALID_WINDOW_DURATION', 'windowDuration')
}

/** Validate the weight a token bucket regains over one window. */
export function assertRefillAmount(refillAmount: number): number {
  return assertPositiveSafeInteger(refillAmount, 'INVALID_REFILL_AMOUNT', 'refillAmount')
}

/** Validate the most keys a keyed table tracks. */
export function assertMaxKeyCount(maxKeyCount: number): number {
  return assertPositiveSafeInteger(maxKeyCount, 'INVALID_MAX_KEY_COUNT', 'maxKeyCount')
}

/** Validate the behavior a keyed table applies to a new key it has no room for. */
export function assertWhenFull(whenFull: KeyedTableFullChoice): KeyedTableFullChoice {
  for (const choice of KEYED_TABLE_FULL_CHOICES) {
    if (choice === whenFull) {
      return whenFull
    }
  }

  throw new RateLimitInvalidInputError(
    'INVALID_WHEN_FULL',
    `whenFull must be one of ${KEYED_TABLE_FULL_CHOICES.join(', ')}, got ${String(whenFull)}`,
  )
}

/**
 * Validate one reading of the injected clock and round it down to whole
 * milliseconds, which is the unit every comparison here is exact in.
 */
export function assertClockReading(reading: number): number {
  if (!Number.isFinite(reading)) {
    throw new RateLimitInvalidInputError('INVALID_CLOCK_READING', `clock must return a finite number, got ${reading}`)
  }

  return Math.floor(reading)
}

/**
 * Reject a construction whose largest product would stop being exact.
 *
 * Every kind's comparison is a product of a weight and a window width, and the
 * counter's is the sum of three such products; past `Number.MAX_SAFE_INTEGER`
 * the comparison would round, which is how a limiter admits one request too
 * many at exactly the boundary it promises to hold.
 */
export function assertExactProducts(capacity: number, windowDuration: number): void {
  const largest = capacity * windowDuration * EXACT_PRODUCT_FACTOR

  if (!Number.isSafeInteger(largest)) {
    throw new RateLimitInvalidInputError(
      'PARAMETERS_TOO_LARGE',
      `capacity ${capacity} times windowDuration ${windowDuration} exceeds exact integer arithmetic`,
    )
  }
}
