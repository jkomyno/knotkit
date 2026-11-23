import { clampClock } from './internal/clamped-clock'
import {
  assertCapacity,
  assertExactProducts,
  assertRefillAmount,
  assertWeight,
  assertWindowDuration,
} from './internal/validation'
import type { RateLimitDecision, RateMeter, TokenBucketOptions } from './rate-limit'

/*
 * A token bucket is usually drawn as a count of tokens that refills at
 * `refillAmount / windowDuration` and never exceeds `capacity`. Running that
 * count means carrying a fraction, because one unit of weight refills over
 * `windowDuration / refillAmount` milliseconds and that quotient is rarely
 * whole. This meter carries the same state as one arrival time instead, in the
 * GCRA encoding:
 *
 *   arrival = arrivalMs + arrivalStep / refillAmount,  0 <= arrivalStep < refillAmount
 *
 * A request of `weight` pushes the arrival time to
 * `max(arrival, now) + weight × windowDuration / refillAmount`, and fits when
 * the pushed time is no further than `capacity × windowDuration / refillAmount`
 * ahead of the reading. Multiplying that comparison by `refillAmount` clears the
 * only fraction in it:
 *
 *   refillAmount × (base − now) + weight × windowDuration  <=  capacity × windowDuration
 *
 * so the interval between two refilled units is never materialised as a
 * fraction, absolute time is never multiplied by the refill amount — which at
 * `Date.now()` scale would lose whole milliseconds to rounding — and every
 * comparison compares integers. The largest value the comparison forms is
 * `2 × capacity × windowDuration` — the debt an arrival time may still owe, plus
 * the weight being taken — and the parameters only reach here once
 * `assertExactProducts` has held `3 × capacity × windowDuration` inside
 * `Number.MAX_SAFE_INTEGER`, so no intermediate rounds.
 *
 * An arrival time at or behind the reading means the bucket is full: every unit
 * it can hold has refilled, so the base of the next push is the reading rather
 * than the arrival. `used` tells that state apart from a meter that has spent
 * nothing yet, whose arrival time is still `0` whatever the clock's scale is.
 */

/**
 * Create a {@link RateMeter} that spends weight from a bucket and refills it at
 * `refillAmount` per `windowDuration`, continuously rather than at a boundary.
 *
 * The bucket holds `capacity` weight when full and regains `refillAmount` over any
 * `windowDuration` of elapsed clock, so a steady stream settles at
 * `refillAmount` per window while an idle client still finds `capacity` waiting. A
 * client that idles and then bursts is throttled from its second unit on, where a
 * `fixed-window` meter forgives the burst at each boundary and a
 * `sliding-window-log` meter gives the weight back only as each request of the
 * first burst ages out of the trailing window.
 *
 * The promise about a trailing window is the one this kind can keep: it admits at
 * most `capacity` plus what refills during that window, and never more than
 * `capacity` at one instant, however long the client was idle before it. Under a
 * monotonic clock its decisions and its `retryAfter` times are exactly the ones a
 * two-number bucket makes, which holds a fractional token count and refills it
 * continuously; this meter reaches them from a single arrival time, so it carries
 * no fraction and cannot drift.
 *
 * Choose it when the caller's contract is a sustained rate rather than a calendar
 * window: tokens per minute in an LLM gateway, requests per second to an upstream
 * API, bytes per second per client. Choose `slidingWindowLogRateLimiter` when a
 * trailing window has to admit exactly `capacity` weight, and
 * `fixedWindowRateLimiter` when the reset has to land on a clock face every client
 * can predict.
 *
 * `peek` answers with the decision `take` would, and neither a `denied` nor a
 * `never-fits` answer spends weight or moves the arrival time, so a caller can ask
 * before it acts. `take` and `peek` read the injected clock, which the meter clamps
 * at its highest reading, so a reading taken now is never below one this meter
 * already saw.
 *
 * `take`, `peek`, and `freshAt` run in O(1) time, and the meter holds O(1) state.
 *
 * @param options - The capacity, the width of one refill window, the weight
 * refilled over it, and the clock every reading comes from.
 * @throws {RateLimitInvalidInputError} With code `INVALID_CAPACITY` when
 * `options.capacity` is not a positive safe integer,
 * `INVALID_WINDOW_DURATION` when `options.windowDuration` is not one,
 * `INVALID_REFILL_AMOUNT` when `options.refillAmount` is not one, or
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
 * const meter = tokenBucketRateLimiter({
 *   capacity: 2,
 *   windowDuration: 1_000,
 *   refillAmount: 1,
 *   clock: time.clock,
 * })
 *
 * meter.take(2) // { outcome: 'allowed' }
 * meter.take(1) // { outcome: 'denied', retryAfter: 1_000 }
 * time.advance(1_000)
 * meter.take(1) // { outcome: 'allowed' }
 * ```
 */
export function tokenBucketRateLimiter(options: TokenBucketOptions): RateMeter {
  const capacity = assertCapacity(options.capacity)
  const windowDuration = assertWindowDuration(options.windowDuration)
  const refillAmount = assertRefillAmount(options.refillAmount)
  assertExactProducts(capacity, windowDuration)

  const read = clampClock(options.clock)

  /** The furthest an arrival time may lead the reading, `capacity × windowDuration`. */
  const capacityProduct = capacity * windowDuration

  // Whether anything was ever admitted, and the arrival time that admission left:
  // a whole millisecond plus a remainder below `refillAmount`, so the fraction is
  // never formed.
  let used = false
  let arrivalMs = 0
  let arrivalStep = 0

  /** Answer for `weight` at the current reading, spending it only when `spend` is set. */
  const decide = (weight: number, spend: boolean): RateLimitDecision => {
    const validated = assertWeight(weight)
    const now = read()

    if (validated > capacity) {
      return { outcome: 'never-fits' }
    }

    // `A <= now` is a full bucket: the arrival time has arrived, so the next push
    // starts from the reading. An arrival at the reading itself is full only when
    // no fraction of a unit is still owed.
    const full = !used || arrivalMs < now || (arrivalMs === now && arrivalStep === 0)
    const baseMs = full ? now : arrivalMs
    const baseStep = full ? 0 : arrivalStep
    const scaled = refillAmount * (baseMs - now) + baseStep + validated * windowDuration

    if (scaled > capacityProduct) {
      // `scaled` leads the capacity product, so the deficit is at least one unit
      // and the refill covers at least one whole millisecond: the wait is never
      // below 1.
      return { outcome: 'denied', retryAfter: Math.ceil((scaled - capacityProduct) / refillAmount) }
    }

    if (spend) {
      used = true
      arrivalMs = now + Math.floor(scaled / refillAmount)
      arrivalStep = scaled % refillAmount
    }

    return { outcome: 'allowed' }
  }

  return Object.freeze({
    kind: 'token-bucket',
    capacity,
    take: (weight: number): RateLimitDecision => decide(weight, true),
    peek: (weight: number): RateLimitDecision => decide(weight, false),
    freshAt: (): number => {
      // A freshness check reads the clock like every other member: it raises the
      // clamped highest reading and rejects a clock that stopped being finite.
      read()

      // The arrival time is the instant the bucket is full again, so the state
      // equals a fresh meter's from then on: at that millisecond when no fraction
      // of a unit is owed, otherwise at the whole millisecond after it.
      return arrivalStep === 0 ? arrivalMs : arrivalMs + 1
    },
  })
}
