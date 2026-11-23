import { float64ArrayDeque } from 'knotkit/deque'
import { clampClock } from './internal/clamped-clock'
import { assertCapacity, assertExactProducts, assertWeight, assertWindowDuration } from './internal/validation'
import type { RateLimitDecision, RateLimiterOptions, RateMeter } from './rate-limit'

/**
 * Create a {@link RateMeter} that keeps the exact instant and weight of every
 * request still inside its trailing window.
 *
 * The window is `(now - windowDuration, now]`: a request taken exactly one
 * window behind `now` has already left it, and one taken a millisecond inside
 * it has not. That makes the promise exact: a trailing window holds exactly
 * the weight taken into it, so a window admits `capacity` worth of traffic in
 * total and refuses the next unit, never one unit early. It makes
 * `retryAfter` exact too — the oldest request whose expiry frees the missing
 * weight names the millisecond the same take fits — so a client that waits and
 * comes back is denied only while other traffic still holds the window. A
 * weight above `capacity` never fits, whatever the window holds.
 *
 * Choose it when the boundary itself is the contract, such as a billing quota
 * or a throttle an adversary probes, and the traffic admitted per window is
 * small. It is the only kind whose trailing-window promise is exact, and the
 * price is one buffered instant per unit of admitted weight: because every
 * weight is a positive integer and the kept weights sum to `capacity` at
 * most, at most `capacity` instants are held.
 *
 * `peek` answers with the decision `take` would, and neither a `denied` nor a
 * `never-fits` answer changes state, so a caller can ask before it spends.
 *
 * `take` and `peek` run in O(k) amortised time, where `k` counts the entries a
 * prune removes plus, on a denial, the entries the exact retry scan walks over;
 * `freshAt` is O(1).
 *
 * @param options - The capacity, the width of the trailing window, and the
 * clock every reading comes from.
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
 * const meter = slidingWindowLogRateLimiter({ capacity: 2, windowDuration: 1_000, clock: time.clock })
 *
 * meter.take(2) // { outcome: 'allowed' }
 * meter.take(1) // { outcome: 'denied', retryAfter: 1_000 }
 * time.advance(1_000)
 * meter.take(1) // { outcome: 'allowed' }
 * ```
 */
export function slidingWindowLogRateLimiter(options: RateLimiterOptions): RateMeter {
  const capacity = assertCapacity(options.capacity)
  const windowDuration = assertWindowDuration(options.windowDuration)
  assertExactProducts(capacity, windowDuration)

  const read = clampClock(options.clock)

  // The instants and the weights of the requests still inside the window, both
  // oldest at the front, plus the weight they sum to. Kept parallel so one
  // prune pops the same entry from both.
  const instants = float64ArrayDeque()
  const weights = float64ArrayDeque()
  let totalWeight = 0

  /** Drop every request at or before the window's excluded edge. */
  const prune = (now: number): void => {
    const oldestKept = now - windowDuration

    while (instants.size > 0 && instants.peekFront() <= oldestKept) {
      instants.popFront()
      totalWeight -= weights.popFront()
    }
  }

  const decide = (weight: number, now: number): RateLimitDecision => {
    prune(now)

    if (weight > capacity) {
      return { outcome: 'never-fits' }
    }

    if (totalWeight + weight <= capacity) {
      return { outcome: 'allowed' }
    }

    // The oldest request that, added to every request before it, covers the
    // weight this take overflows by. Pruning left it inside the window, so its
    // expiry is at least one millisecond ahead of `now`.
    const overflow = totalWeight + weight - capacity
    let freed = 0
    let index = 0

    while (freed < overflow) {
      freed += weights.at(index)
      index += 1
    }

    return { outcome: 'denied', retryAfter: instants.at(index - 1) + windowDuration - now }
  }

  return Object.freeze({
    kind: 'sliding-window-log',
    capacity,
    take: (weight: number): RateLimitDecision => {
      assertWeight(weight)
      const now = read()
      const decision = decide(weight, now)

      if (decision.outcome === 'allowed') {
        instants.pushBack(now)
        weights.pushBack(weight)
        totalWeight += weight
      }

      return decision
    },
    peek: (weight: number): RateLimitDecision => {
      assertWeight(weight)

      return decide(weight, read())
    },
    freshAt: (): number => {
      const now = read()

      // An empty log is the only state that has spent nothing, because every
      // kept weight is a positive integer.
      if (instants.size === 0) {
        return now
      }

      return instants.peekFront() + windowDuration
    },
  })
}
