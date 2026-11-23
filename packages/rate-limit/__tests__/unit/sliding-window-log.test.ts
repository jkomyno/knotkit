import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { scriptedClock } from 'knotkit/testing'
import { slidingWindowLogRateLimiter } from '../../src/sliding-window-log'
import { captureError, invalidInput } from './helpers/harness'

const WINDOW = 1_000

describe('slidingWindowLogRateLimiter', () => {
  it('admits three takes inside a capacity-3 window and denies the fourth until the first expires', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 3, windowDuration: WINDOW, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    time.advance(10)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    time.advance(10)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    time.advance(480)
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 500 })

    time.advance(500)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
  })

  it('weighs each logged take and denies a partially fitting one until the oldest weight expires', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 5, windowDuration: WINDOW, clock: time.clock })

    expect(meter.take(3)).toEqual({ outcome: 'allowed' })
    time.advance(100)
    expect(meter.take(2)).toEqual({ outcome: 'allowed' })

    time.advance(899)
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 1 })

    time.advance(1)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
  })

  it('holds at most capacity entries and matches a reference trailing window across generated traffic', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.integer({ min: 1, max: 40 }),
        fc.array(fc.record({ advance: fc.nat({ max: 120 }), weight: fc.integer({ min: 1, max: 8 }) }), {
          maxLength: 80,
        }),
        (capacity, windowDuration, steps) => {
          const time = scriptedClock()
          const meter = slidingWindowLogRateLimiter({ capacity, windowDuration, clock: time.clock })
          const held: Array<{ readonly instant: number; readonly weight: number }> = []
          let now = 0

          for (const step of steps) {
            now += step.advance
            time.set(now)

            while (held.length > 0 && held[0].instant <= now - windowDuration) {
              held.shift()
            }

            const heldWeight = held.reduce((sum, entry) => sum + entry.weight, 0)
            const decision = meter.take(step.weight)
            const expected =
              step.weight > capacity ? 'never-fits' : heldWeight + step.weight <= capacity ? 'allowed' : 'denied'

            if (decision.outcome === 'allowed') {
              held.push({ instant: now, weight: step.weight })
            }

            expect(decision.outcome).toBe(expected)
            expect(held.length).toBeLessThanOrEqual(capacity)
            expect(held.reduce((sum, entry) => sum + entry.weight, 0)).toBeLessThanOrEqual(capacity)
          }
        },
      ),
    )
  })

  it('names the oldest request whose expiry frees the whole overflow', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 5, windowDuration: WINDOW, clock: time.clock })

    for (const instant of [0, 100, 200, 300, 400]) {
      time.set(instant)
      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    }

    expect(meter.take(3)).toEqual({ outcome: 'denied', retryAfter: 800 })

    time.set(1_200)
    expect(meter.take(3)).toEqual({ outcome: 'allowed' })
  })

  it('holds its pruned state when the clock steps backwards', () => {
    const forwardTime = scriptedClock()
    const forward = slidingWindowLogRateLimiter({ capacity: 2, windowDuration: WINDOW, clock: forwardTime.clock })
    forward.take(2)
    forwardTime.advance(WINDOW)
    forward.take(1)
    forwardTime.advance(1)
    forward.take(1)
    const forwardDecision = forward.peek(2)

    const rewoundTime = scriptedClock()
    const rewound = slidingWindowLogRateLimiter({ capacity: 2, windowDuration: WINDOW, clock: rewoundTime.clock })
    rewound.take(2)
    rewoundTime.advance(WINDOW)
    rewound.take(1)
    rewoundTime.advance(1)
    rewound.take(1)
    rewoundTime.set(0)
    const rewoundDecision = rewound.peek(2)

    expect(forwardDecision).toEqual({ outcome: 'denied', retryAfter: 1_000 })
    expect(rewoundDecision).toEqual(forwardDecision)
  })

  it('leaves the next peek and take unchanged after a denial', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 1, windowDuration: WINDOW, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    const denied = meter.take(1)

    expect(denied).toEqual({ outcome: 'denied', retryAfter: 1_000 })
    expect(meter.peek(1)).toEqual(denied)
    expect(meter.take(1)).toEqual(denied)
  })

  it('answers peek with the decision the following take makes, spending nothing', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 2, windowDuration: WINDOW, clock: time.clock })

    expect(meter.peek(2)).toEqual({ outcome: 'allowed' })
    expect(meter.peek(2)).toEqual({ outcome: 'allowed' })
    expect(meter.take(2)).toEqual({ outcome: 'allowed' })

    expect(meter.peek(1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
  })

  it('admits a weight equal to capacity and reports a larger one as never-fits without changing state', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 3, windowDuration: WINDOW, clock: time.clock })

    expect(meter.take(4)).toEqual({ outcome: 'never-fits' })
    expect(meter.freshAt()).toBe(0)

    expect(meter.take(3)).toEqual({ outcome: 'allowed' })
    expect(meter.freshAt()).toBe(WINDOW)
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: WINDOW })
  })

  it('rejects a weight that is not a positive safe integer', () => {
    const time = scriptedClock()
    const meter = slidingWindowLogRateLimiter({ capacity: 3, windowDuration: WINDOW, clock: time.clock })

    for (const weight of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
      const error = captureError(() => meter.take(weight))

      expect(error).toEqual(invalidInput('INVALID_WEIGHT'))
      expect(() => meter.peek(weight)).toThrowError(invalidInput('INVALID_WEIGHT'))
    }
  })

  it('rejects a clock reading that is not finite', () => {
    const meter = slidingWindowLogRateLimiter({
      capacity: 1,
      windowDuration: WINDOW,
      clock: () => Number.POSITIVE_INFINITY,
    })

    expect(() => meter.take(1)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
    expect(() => meter.peek(1)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
    expect(() => meter.freshAt()).toThrowError(invalidInput('INVALID_CLOCK_READING'))
  })

  it('rejects a capacity that is not a positive safe integer', () => {
    const time = scriptedClock()

    expect(() => slidingWindowLogRateLimiter({ capacity: 0, windowDuration: WINDOW, clock: time.clock })).toThrowError(
      invalidInput('INVALID_CAPACITY'),
    )
  })

  it('admits the retried take at retryAfter and denies it a millisecond earlier', () => {
    const time = scriptedClock(5_000)
    const meter = slidingWindowLogRateLimiter({ capacity: 3, windowDuration: WINDOW, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    time.set(5_010)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    time.set(5_020)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    const denied = meter.take(1)

    expect(denied).toEqual({ outcome: 'denied', retryAfter: 980 })

    time.advance(979)
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 1 })

    time.advance(1)
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
  })
})
