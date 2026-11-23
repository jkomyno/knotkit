import assert from 'node:assert/strict'
import type { RateLimitDecision } from '../../../src'

/**
 * A two-number token bucket: the oracle `tokenBucketRateLimiter` is held to.
 *
 * It is written from the textbook shape rather than from the shipped encoding,
 * so an error in one is unlikely to be the same error in the other. The state is
 * a token count that refills continuously at `refillAmount / windowDuration` and
 * never exceeds `capacity`, and a `retryAfter` that is found by searching for the
 * least whole millisecond after which the same take fits.
 *
 * The count is carried as an integer numerator over `windowDuration` —
 * `tokens = held / windowDuration` — rather than as a `number` fraction: every
 * quantity here is a whole number of milliseconds times a whole refill amount, so
 * the numerator stays exact, while a binary fraction cannot hold a third of a
 * millisecond. That difference is not academic: over 300 000 random schedules at
 * these sizes, a `number`-valued count reported a different `retryAfter` from the
 * shipped meter on 8 142 of them, at comparisons the package states are exact.
 */
export interface TwoNumberBucket {
  /**
   * The decision {@link take} would report at `now`, without spending weight or
   * moving the reading it refilled to. O(1) when the weight fits,
   * O(log(capacity × windowDuration)) when it does not.
   */
  readonly peek: (now: number, weight: number) => RateLimitDecision
  /**
   * Spend `weight` at `now`, or report why it does not fit. `now` must not go
   * backwards. O(1) when the weight fits, O(log(capacity × windowDuration)) when
   * it does not.
   */
  readonly take: (now: number, weight: number) => RateLimitDecision
}

/**
 * Build a {@link TwoNumberBucket} holding `capacity` weight when full.
 *
 * @param capacity - The most weight the bucket holds, a positive integer.
 * @param windowDuration - The span over which `refillAmount` weight refills, a
 * positive integer.
 * @param refillAmount - The weight refilled over one `windowDuration`, a positive
 * integer.
 */
export function twoNumberBucket(capacity: number, windowDuration: number, refillAmount: number): TwoNumberBucket {
  const full = capacity * windowDuration

  // Tokens held, as `held / windowDuration`, and the reading the count was last
  // refilled to. `lastMs` starts unset because there is nothing to refill from
  // until the first reading arrives.
  let held = full
  let lastMs: number | undefined

  /** The tokens that would be held at `now`, refilling continuously and capped at `full`. O(1). */
  const availableAt = (now: number): number => {
    if (lastMs === undefined) {
      return full
    }

    return Math.min(full, held + (now - lastMs) * refillAmount)
  }

  /**
   * The least whole millisecond after which `weight` fits from `available`, found
   * by binary search over `1 .. capacity × windowDuration`. The upper bound covers
   * every wait: a bucket that still owes its whole capacity needs up to
   * `capacity × windowDuration / refillAmount` milliseconds to regain one weight,
   * which passes `2 × windowDuration` as soon as `capacity` is more than twice the
   * refill amount.
   */
  const leastRetryAfter = (available: number, weight: number): number => {
    const needed = weight * windowDuration
    let low = 1
    let high = capacity * windowDuration

    while (low < high) {
      const middle = Math.floor((low + high) / 2)

      if (Math.min(full, available + middle * refillAmount) >= needed) {
        high = middle
      } else {
        low = middle + 1
      }
    }

    assert.ok(Math.min(full, available + low * refillAmount) >= needed, `no wait up to ${low} fits ${weight}`)
    assert.ok(low === 1 || Math.min(full, available + (low - 1) * refillAmount) < needed, `${low} is not the least`)

    return low
  }

  const decide = (now: number, weight: number, spend: boolean): RateLimitDecision => {
    const available = availableAt(now)

    if (weight > capacity) {
      return { outcome: 'never-fits' }
    }

    if (available >= weight * windowDuration) {
      if (spend) {
        held = available - weight * windowDuration
        lastMs = now
      }

      return { outcome: 'allowed' }
    }

    const retryAfter = leastRetryAfter(available, weight)

    if (spend) {
      // A denial keeps the tokens, but the reading it refilled to is now water
      // under the bridge: the same count is worth more at a later reading.
      held = available
      lastMs = now
    }

    return { outcome: 'denied', retryAfter }
  }

  return Object.freeze({
    peek: (now: number, weight: number): RateLimitDecision => decide(now, weight, false),
    take: (now: number, weight: number): RateLimitDecision => decide(now, weight, true),
  })
}
