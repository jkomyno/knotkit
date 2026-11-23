import type { Clock } from 'knotkit/cache'
import { assertClockReading } from './validation'

/**
 * Read the injected clock: a whole number of milliseconds that never goes below
 * the highest reading this function has already reported.
 *
 * Servers pass `Date.now()`, which can step backwards, and every kind here
 * measures elapsed time from a reading it stored. Passing a regressed reading
 * through would rewind a window's index or move a bucket's arrival time back,
 * which forgives the client exactly when the server is least able to afford it.
 * Clamping is the cheapest answer that keeps every decision replayable: one
 * highest reading per owner, and the meter sees time move forward or stand
 * still. The other side of the same rule is a freeze: after a reading far ahead,
 * a clock that comes back behind it cannot roll a window or refill a bucket, so
 * the meter stays where that jump left it until the clock passes the jump again.
 * That is the price of never forgiving a client, and it is bounded by how far
 * the clock really jumped.
 */
export type ClampedClock = () => number

/**
 * Wrap a caller's clock in a {@link ClampedClock}: round each reading down to
 * whole milliseconds and hold it at the highest value seen so far.
 *
 * The wrapper is one per owner. A standalone meter clamps the clock it was
 * constructed with; a keyed table clamps the caller's clock once and builds
 * every meter it holds with that one wrapper, so a meter the table forgot and
 * rebuilt sees the same time as the one it replaced. Every read raises the
 * highest value, `peek` and a freshness check included.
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
