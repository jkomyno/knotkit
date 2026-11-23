import fc from 'fast-check'
import { scriptedClock } from 'knotkit/testing'
import { describe, expect, it } from 'vitest'
import { tokenBucketRateLimiter } from '../../src/token-bucket'
import type { RateLimitDecision } from '../../src/rate-limit'
import { captureError, invalidInput } from './helpers/harness'
import { twoNumberBucket } from './helpers/two-number-bucket'

/** The wait a denial reports, or `NaN` when the decision was not a denial, so an assertion on it fails. */
function retryAfterOf(decision: RateLimitDecision): number {
  if (decision.outcome !== 'denied') {
    return Number.NaN
  }

  return decision.retryAfter
}

describe('tokenBucketRateLimiter', () => {
  it('reports its kind and capacity', () => {
    const meter = tokenBucketRateLimiter({
      capacity: 2,
      windowDuration: 10,
      refillAmount: 1,
      clock: scriptedClock().clock,
    })

    expect(meter.kind).toBe('token-bucket')
    expect(meter.capacity).toBe(2)
  })

  it('admits two weight-1 takes at one instant and denies the third for the rest of the window', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 1, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    // The two admits leave the arrival time at 20, and a weight-1 take at 0 would
    // push it to 30, ten scaled units past the bucket's reach. One unit refills per
    // 10 ms, so the whole window is the wait.
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 10 })

    // One millisecond of the wait is left at 9, and the arrival time has arrived
    // by 10, so the bucket is full again.
    time.set(9)
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 1 })

    time.set(10)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
  })

  it('admits three takes a fixed window of 10 ms would deny, because the refill is continuous', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 2, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    // The two admits leave the arrival time at 10; at 5 the refill has already
    // given back half a window's worth, so the third fits. A fixed window of 10 ms
    // that started at 0 holds both admits and denies this third.
    time.set(5)

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
  })

  it('admits what a fixed window admits when every request arrives on a window boundary', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 2, clock: time.clock })

    // A fixed-window counter on the same grid: capacity per anchored window.
    let windowIndex = -1
    let spent = 0
    const admitsFixedWindow = (now: number): boolean => {
      const index = Math.floor(now / 10)

      if (index !== windowIndex) {
        windowIndex = index
        spent = 0
      }

      if (spent >= 2) {
        return false
      }

      spent += 1
      return true
    }

    // Spending the whole refill on the boundary, a bucket is indistinguishable from
    // the fixed window on this schedule: two admits and a denial per window, in
    // each of the windows the readings visit.
    for (const boundary of [0, 10, 20, 30]) {
      time.set(boundary)

      for (let request = 0; request < 4; request += 1) {
        expect(meter.take(1).outcome === 'allowed').toBe(admitsFixedWindow(boundary))
      }
    }
  })

  it('matches a continuously refilled two-number bucket under a monotonic clock', () => {
    const scheduleArb = fc.record({
      capacity: fc.integer({ min: 1, max: 4 }),
      windowDuration: fc.integer({ min: 1, max: 12 }),
      refillAmount: fc.integer({ min: 1, max: 6 }),
      gaps: fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 1, maxLength: 16 }),
      weights: fc.array(fc.nat(), { minLength: 1, maxLength: 16 }),
    })

    fc.assert(
      fc.property(scheduleArb, ({ capacity, windowDuration, refillAmount, gaps, weights }) => {
        const time = scriptedClock()
        const meter = tokenBucketRateLimiter({ capacity, windowDuration, refillAmount, clock: time.clock })
        const model = twoNumberBucket(capacity, windowDuration, refillAmount)
        let now = 0

        for (let step = 0; step < weights.length; step += 1) {
          now += gaps[step % gaps.length]
          time.set(now)

          const weight = 1 + (weights[step] % capacity)

          // Both answers come from the same state, the reading included, so a
          // `peek` that spent weight or moved the arrival time would show up as a
          // different `take` after it.
          expect(meter.peek(weight)).toEqual(model.peek(now, weight))
          expect(meter.take(weight)).toEqual(model.take(now, weight))
        }
      }),
      { seed: 20261123, numRuns: 500 },
    )
  })

  it('stays exact at Date.now scale with a refill far above one weight per millisecond', () => {
    const start = 1_700_000_000_000
    const time = scriptedClock(start)
    const meter = tokenBucketRateLimiter({
      capacity: 2,
      windowDuration: 60_000,
      refillAmount: 1_000_000,
      clock: time.clock,
    })
    const model = twoNumberBucket(2, 60_000, 1_000_000)

    expect(meter.take(1)).toEqual(model.take(start, 1))
    expect(meter.take(1)).toEqual(model.take(start, 1))

    // Two weight-1 takes leave a debt of 60 000 scaled units, and the refill covers
    // a million of them per millisecond: the model's least wait is one millisecond,
    // not zero, and not a division of a 13-digit reading.
    const denial = meter.take(1)

    expect(denial).toEqual({ outcome: 'denied', retryAfter: 1 })
    expect(denial).toEqual(model.take(start, 1))
  })

  it('admits three weight-1 takes per second at steady state', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 3, windowDuration: 1_000, refillAmount: 3, clock: time.clock })

    for (const second of [0, 1_000, 2_000, 3_000]) {
      time.set(second)

      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
      expect(meter.take(1)).toEqual({ outcome: 'allowed' })

      // The fourth needs one weight of the three per second the bucket regains, and
      // a whole millisecond must pass before a third of one has: 334 ms.
      expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 334 })
    }
  })

  it('reports a weight above capacity as never fitting without moving the arrival time', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 1, clock: time.clock })

    const neverFits = meter.take(3)

    expect(neverFits).toEqual({ outcome: 'never-fits' })
    expect('retryAfter' in neverFits).toBe(false)
    expect(meter.peek(3)).toEqual({ outcome: 'never-fits' })

    // The refusal left the bucket full: both admits a fresh bucket allows are still
    // there, and the third is the denial a fresh bucket reports.
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 10 })
  })

  it('admits the same take exactly at retryAfter and denies it one millisecond earlier', () => {
    const cases = [
      { capacity: 2, windowDuration: 10, refillAmount: 1 },
      { capacity: 3, windowDuration: 1_000, refillAmount: 7 },
      { capacity: 5, windowDuration: 7, refillAmount: 4 },
    ]

    for (const { capacity, windowDuration, refillAmount } of cases) {
      const options = { capacity, windowDuration, refillAmount }

      // A meter that spent its whole capacity at 0 and asked once more at `reading`.
      const takeAt = (reading: number): RateLimitDecision => {
        const time = scriptedClock()
        const meter = tokenBucketRateLimiter({ ...options, clock: time.clock })

        expect(meter.take(capacity)).toEqual({ outcome: 'allowed' })
        time.set(reading)

        return meter.take(1)
      }

      const retryAfter = retryAfterOf(takeAt(0))

      expect(retryAfter).toBeGreaterThan(0)
      expect(takeAt(retryAfter)).toEqual({ outcome: 'allowed' })
      expect(takeAt(retryAfter - 1)).toEqual({ outcome: 'denied', retryAfter: 1 })
    }
  })

  it('rejects a weight that is not a positive safe integer', () => {
    const meter = tokenBucketRateLimiter({
      capacity: 10,
      windowDuration: 1_000,
      refillAmount: 1,
      clock: scriptedClock().clock,
    })

    for (const weight of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
      expect(captureError(() => meter.take(weight))).toEqual(invalidInput('INVALID_WEIGHT'))
      expect(captureError(() => meter.peek(weight))).toEqual(invalidInput('INVALID_WEIGHT'))
    }
  })

  it('rejects a clock that returns a non-finite reading', () => {
    const meter = tokenBucketRateLimiter({
      capacity: 2,
      windowDuration: 10,
      refillAmount: 1,
      clock: () => Number.POSITIVE_INFINITY,
    })

    expect(captureError(() => meter.take(1))).toEqual(invalidInput('INVALID_CLOCK_READING'))
    expect(captureError(() => meter.peek(1))).toEqual(invalidInput('INVALID_CLOCK_READING'))
    expect(captureError(() => meter.freshAt())).toEqual(invalidInput('INVALID_CLOCK_READING'))
  })

  it('rejects construction parameters it cannot honour exactly', () => {
    const time = scriptedClock()

    expect(
      captureError(() =>
        tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 0, clock: time.clock }),
      ),
    ).toEqual(invalidInput('INVALID_REFILL_AMOUNT'))
    expect(
      captureError(() =>
        tokenBucketRateLimiter({ capacity: 0, windowDuration: 10, refillAmount: 1, clock: time.clock }),
      ),
    ).toEqual(invalidInput('INVALID_CAPACITY'))
    expect(
      captureError(() =>
        tokenBucketRateLimiter({ capacity: 2, windowDuration: 0, refillAmount: 1, clock: time.clock }),
      ),
    ).toEqual(invalidInput('INVALID_WINDOW_DURATION'))
    expect(
      captureError(() =>
        tokenBucketRateLimiter({
          capacity: 1_000_000_000,
          windowDuration: 1_000_000_000,
          refillAmount: 1,
          clock: time.clock,
        }),
      ),
    ).toEqual(invalidInput('PARAMETERS_TOO_LARGE'))
  })
})
