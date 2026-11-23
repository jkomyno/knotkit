import { clampClock } from './internal/clamped-clock'
import { assertCapacity, assertExactProducts, assertWeight, assertWindowDuration } from './internal/validation'
import type { RateLimitDecision, RateLimiterOptions, RateMeter } from './rate-limit'

/**
 * Create a {@link RateMeter} that estimates a trailing window from the two
 * anchored windows it overlaps.
 *
 * The state is the current window's spend and the previous window's. A request
 * fits when `previous × (windowDuration − elapsed) + (current + weight) ×
 * windowDuration` is within `capacity × windowDuration`, which counts the
 * previous window as if its weight had been spread evenly over it and only the
 * part still inside the trailing window mattered. That assumption is the whole
 * economy of the kind: two counters and one index per key, where the log needs
 * one buffered instant per unit of admitted weight.
 *
 * The promise is therefore approximate, and it is stated as its worst case. With
 * the previous window's weight spread evenly, every trailing window of that width
 * admits exactly `capacity`. With it clustered instead, the trailing window
 * ending `elapsed` milliseconds into the current one can hold up to
 * `capacity + previous × (elapsed / windowDuration)`, approaching
 * `2 × capacity` as that window's end comes near: the estimate has by then
 * forgotten weight that a window of that width still counts.
 *
 * Choose it when a smoothed throttle is enough — an API key's requests per
 * minute, a crawler's pages per hour — and the caller would rather pay two
 * counters per key than an exact scan. Choose `slidingWindowLogRateLimiter` when
 * the trailing window has to be exact, and `fixedWindowRateLimiter` when a
 * boundary burst up to twice the capacity has to be admitted at the lowest cost
 * anyway.
 *
 * `peek` answers with the decision `take` would, and neither a `denied` nor a
 * `never-fits` answer spends weight, so a caller can ask before it acts.
 * `take` and `peek` read the injected clock, which the meter clamps at its
 * highest reading, so a reading taken now is never below one this meter already
 * saw.
 *
 * `take`, `peek`, and `freshAt` run in O(1) time, and the meter holds O(1)
 * state.
 *
 * @param options - The capacity, the width of the anchored windows, and the clock
 * every reading comes from.
 * @throws {RateLimitInvalidInputError} With code `INVALID_CAPACITY` when
 * `options.capacity` is not a positive safe integer,
 * `INVALID_WINDOW_DURATION` when `options.windowDuration` is not one, or
 * `PARAMETERS_TOO_LARGE` when three times `capacity x windowDuration` would stop
 * being exact.
 * @throws {RateLimitInvalidInputError} With code `INVALID_WEIGHT` from `take`
 * and `peek` when the weight is not a positive safe integer, and
 * `INVALID_CLOCK_READING` from `take`, `peek`, and `freshAt` when the injected
 * clock returns a number that is not finite.
 *
 * @example
 * ```ts
 * const time = scriptedClock()
 * const meter = slidingWindowCounterRateLimiter({ capacity: 2, windowDuration: 1_000, clock: time.clock })
 *
 * meter.take(2) // { outcome: 'allowed' }
 * meter.take(1) // { outcome: 'denied', retryAfter: 1_500 }
 * time.advance(1_500)
 * meter.take(1) // { outcome: 'allowed' }
 * ```
 */
export function slidingWindowCounterRateLimiter(options: RateLimiterOptions): RateMeter {
  const capacity = assertCapacity(options.capacity)
  const windowDuration = assertWindowDuration(options.windowDuration)
  assertExactProducts(capacity, windowDuration)

  const read = clampClock(options.clock)
  const capacityProduct = capacity * windowDuration

  // The window the spend belongs to, the weight spent in it, and the weight the
  // window before it spent. The index starts below every window a finite reading
  // can name, so the first read empties both counters.
  let windowIndex = Number.NEGATIVE_INFINITY
  let current = 0
  let previous = 0

  /** Move the counters onto the window `now` falls in, shifting the spend at most one window. */
  const refresh = (now: number): void => {
    const index = Math.floor(now / windowDuration)

    if (index > windowIndex + 1) {
      // Two windows passed with no reading: neither holds spend a trailing window
      // of one width can still see.
      previous = 0
      current = 0
    } else if (index === windowIndex + 1) {
      previous = current
      current = 0
    }

    windowIndex = index
  }

  /**
   * The least wait, in whole milliseconds, after which `weight` fits again with no
   * other traffic: inside the current window while the previous window's decay
   * leaves room, else inside the window after it, else at the start of the window
   * where both counters are empty.
   *
   * A denial with an empty previous window means `current + weight` already
   * exceeds the capacity, because only the current window contributes; so the
   * oldest instant that can fit is the next window's, and no boundary answer
   * exists to return first.
   */
  const retryAfterFor = (weight: number, now: number, elapsed: number): number => {
    if (previous > 0) {
      const need = previous * (windowDuration - elapsed) + (current + weight) * windowDuration - capacityProduct
      const delta = Math.ceil(need / previous)

      if (delta <= windowDuration - elapsed) {
        return delta
      }
    }

    // The next window inherits this window's spend as its previous one, so the
    // weight missing now is what that inheritance has to decay away. This branch is
    // reached only when `weight` is within `capacity`, so `current` is above zero
    // and the quotient below is the millisecond the inherited spend has decayed by
    // enough.
    const intoNextWindow = Math.ceil(((current + weight - capacity) * windowDuration) / current)

    if (intoNextWindow <= windowDuration - 1) {
      return windowDuration - elapsed + intoNextWindow
    }

    // Two windows from this one, both counters are empty.
    return (windowIndex + 2) * windowDuration - now
  }

  /** Answer for `weight` in the current window, spending it only when `spend` is set. */
  const decide = (weight: number, spend: boolean): RateLimitDecision => {
    const validated = assertWeight(weight)
    const now = read()
    refresh(now)

    if (validated > capacity) {
      return { outcome: 'never-fits' }
    }

    const elapsed = now - windowIndex * windowDuration
    const weighted = previous * (windowDuration - elapsed) + (current + validated) * windowDuration

    if (weighted <= capacityProduct) {
      if (spend) {
        current += validated
      }

      return { outcome: 'allowed' }
    }

    return { outcome: 'denied', retryAfter: retryAfterFor(validated, now, elapsed) }
  }

  return Object.freeze({
    kind: 'sliding-window-counter',
    capacity,
    take: (weight: number): RateLimitDecision => decide(weight, true),
    peek: (weight: number): RateLimitDecision => decide(weight, false),
    freshAt: (): number => {
      const now = read()
      refresh(now)

      // Counters that hold nothing equal a fresh meter at this reading; otherwise
      // the estimate still sees them until the window after the next one starts.
      // That instant is conservative rather than tight: with an empty current
      // counter and a spent previous one, the estimate is already fresh at the
      // next boundary, and the table may keep the key one window longer than it
      // needs to. Forgetting early is the one answer it must never give.
      if (current === 0 && previous === 0) {
        return now
      }

      return (windowIndex + 2) * windowDuration
    },
  })
}
