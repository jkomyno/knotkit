import type { Clock } from 'knotkit/cache'
import { assertClockReading } from './validation'

/**
 * Read the injected clock: a whole number of milliseconds that never goes below
 * the highest reading this function has already reported.
 */
export type ClampedClock = () => number

/**
 * Wrap a caller's clock in a {@link ClampedClock}: round each reading down to
 * whole milliseconds and hold it at the highest value seen so far.
 *
 * @param clock - The time source to read through.
 * @throws {RateLimitInvalidInputError} With code `INVALID_CLOCK_READING` when
 * the clock returns a number that is not finite.
 */
export function clampClock(clock: Clock): ClampedClock {
  let highest = Number.NEGATIVE_INFINITY

  return (): number => {
    const whole = assertClockReading(clock())

    if (whole > highest) {
      highest = whole
    }

    return highest
  }
}
