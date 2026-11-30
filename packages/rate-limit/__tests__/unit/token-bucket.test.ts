import fc from 'fast-check'
import { scriptedClock } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { tokenBucketRateLimiter } from '../../src'
import { captureError, INVALID_WEIGHTS, invalidInput } from './helpers/harness'
import { twoNumberBucket } from './helpers/two-number-bucket'
import { referenceFixedWindow } from './helpers/window-references'

const ONE_THIRD_OF_A_SECOND_ROUNDED_UP = 334

describe('tokenBucketRateLimiter', () => {
  it('admits two weight-1 takes at one instant and denies the third until one unit refills', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 1, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 10 })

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

    time.set(5)

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
  })

  it('admits what a fixed window admits when a whole refill is spent on each window boundary', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 2, clock: time.clock })
    const fixedWindow = referenceFixedWindow(2, 10)

    for (const boundary of [0, 10, 20, 30]) {
      time.set(boundary)

      for (let request = 0; request < 4; request += 1) {
        expect(meter.take(1).outcome).toBe(fixedWindow.take(boundary, 1).outcome)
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

    const denial = meter.take(1)

    expect(denial).toEqual({ outcome: 'denied', retryAfter: 1 })
    expect(denial).toEqual(model.take(start, 1))
  })

  it('admits three weight-1 takes per second at steady state and waits a whole third of a second for the fourth', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 3, windowDuration: 1_000, refillAmount: 3, clock: time.clock })

    for (const second of [0, 1_000, 2_000, 3_000]) {
      time.set(second)

      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
      expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: ONE_THIRD_OF_A_SECOND_ROUNDED_UP })
    }
  })

  it('reports a weight above capacity as never fitting without moving the arrival time', () => {
    const time = scriptedClock()
    const meter = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 1, clock: time.clock })
    const neverFits = meter.take(3)

    expect(neverFits).toEqual({ outcome: 'never-fits' })
    expect('retryAfter' in neverFits).toBe(false)
    expect(meter.peek(3)).toEqual({ outcome: 'never-fits' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 10 })
  })

  it('reports fresh at its arrival time, and at the next whole millisecond while a fraction of a unit is owed', () => {
    const time = scriptedClock()
    const whole = tokenBucketRateLimiter({ capacity: 2, windowDuration: 10, refillAmount: 1, clock: time.clock })
    const fractional = tokenBucketRateLimiter({
      capacity: 3,
      windowDuration: 1_000,
      refillAmount: 3,
      clock: time.clock,
    })

    expect(whole.freshAt()).toBe(0)

    whole.take(1)
    fractional.take(1)

    expect(whole.freshAt()).toBe(10)
    expect(fractional.freshAt()).toBe(ONE_THIRD_OF_A_SECOND_ROUNDED_UP)

    whole.take(1)
    time.set(5)

    expect(whole.freshAt()).toBe(20)
  })

  it('rejects a weight that is not a positive safe integer', () => {
    const meter = tokenBucketRateLimiter({
      capacity: 10,
      windowDuration: 1_000,
      refillAmount: 1,
      clock: scriptedClock().clock,
    })

    for (const weight of INVALID_WEIGHTS) {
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
