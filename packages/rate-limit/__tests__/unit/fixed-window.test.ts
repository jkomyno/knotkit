import fc from 'fast-check'
import { type ScriptedClock, scriptedClock } from 'knotkit/testing'
import { describe, expect, it } from 'vitest'
import { fixedWindowRateLimiter } from '../../src/fixed-window'
import type { RateLimitDecision, RateMeter } from '../../src/rate-limit'
import { captureError, invalidInput } from './helpers/harness'

const ONE_DAY = 86_400_000

/** The wait a denial reports, or `NaN` when the decision was not a denial, so an assertion on it fails. */
function retryAfterOf(decision: RateLimitDecision): number {
  if (decision.outcome !== 'denied') {
    return Number.NaN
  }

  return decision.retryAfter
}

/** A meter that spent `capacity` weight-1 takes at `reading`, plus the clock a later probe advances. */
function spentMeter(
  capacity: number,
  windowDuration: number,
  reading: number,
): { readonly meter: RateMeter; readonly time: ScriptedClock } {
  const time = scriptedClock(reading)
  const meter = fixedWindowRateLimiter({ capacity, windowDuration, clock: time.clock })

  for (let take = 0; take < capacity; take += 1) {
    meter.take(1)
  }

  return { meter, time }
}

/** The decision a meter that spent `capacity` weight-1 takes at `reading` reports for one more at `probe`. */
function decideAt(capacity: number, windowDuration: number, reading: number, probe: number): RateLimitDecision {
  const { meter, time } = spentMeter(capacity, windowDuration, reading)

  time.set(probe)

  return meter.take(1)
}

describe('fixedWindowRateLimiter', () => {
  it('denies a second take in the same window and names the milliseconds until the next one', () => {
    const time = scriptedClock(1_500)
    const meter = fixedWindowRateLimiter({ capacity: 1, windowDuration: 1_000, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    // A backward step: the meter holds the highest reading it has seen, so the
    // denial is measured from 1_500, not from 900.
    time.set(900)

    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 500 })
  })

  it('admits twice its capacity across a window boundary, then closes the window after it', () => {
    const time = scriptedClock(999)
    const meter = fixedWindowRateLimiter({ capacity: 2, windowDuration: 1_000, clock: time.clock })

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    time.set(1_000)

    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
  })

  it('answers peek as take would without spending the weight', () => {
    const time = scriptedClock(1_500)
    const meter = fixedWindowRateLimiter({ capacity: 2, windowDuration: 1_000, clock: time.clock })

    expect(meter.peek(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    expect(meter.take(1)).toEqual({ outcome: 'allowed' })

    const denial = meter.take(1)

    expect(denial).toEqual({ outcome: 'denied', retryAfter: 500 })
    expect(meter.peek(1)).toEqual(denial)
  })

  it('admits the whole capacity at once and reports a weight above it as never fitting', () => {
    const time = scriptedClock(1_500)
    const meter = fixedWindowRateLimiter({ capacity: 5, windowDuration: 1_000, clock: time.clock })

    const neverFits = meter.take(6)

    expect(neverFits).toEqual({ outcome: 'never-fits' })
    expect('retryAfter' in neverFits).toBe(false)
    expect(meter.take(5)).toEqual({ outcome: 'allowed' })
    expect(meter.take(6)).toEqual({ outcome: 'never-fits' })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 500 })
  })

  it('reports the end of a spent window as the instant its state is fresh again, and the reading when nothing was spent', () => {
    const time = scriptedClock(1_500)
    const meter = fixedWindowRateLimiter({ capacity: 1, windowDuration: 1_000, clock: time.clock })

    expect(meter.freshAt()).toBe(1_500)

    meter.take(1)

    expect(meter.freshAt()).toBe(2_000)

    time.set(2_000)

    expect(meter.freshAt()).toBe(2_000)
  })

  it('rejects a weight that is not a positive safe integer', () => {
    const time = scriptedClock(1_500)
    const meter = fixedWindowRateLimiter({ capacity: 10, windowDuration: 1_000, clock: time.clock })

    for (const weight of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
      expect(captureError(() => meter.take(weight))).toEqual(invalidInput('INVALID_WEIGHT'))
      expect(captureError(() => meter.peek(weight))).toEqual(invalidInput('INVALID_WEIGHT'))
    }
  })

  it('rejects a clock that returns a non-finite reading', () => {
    const meter = fixedWindowRateLimiter({
      capacity: 1,
      windowDuration: 1_000,
      clock: () => Number.POSITIVE_INFINITY,
    })

    expect(captureError(() => meter.take(1))).toEqual(invalidInput('INVALID_CLOCK_READING'))
    expect(captureError(() => meter.peek(1))).toEqual(invalidInput('INVALID_CLOCK_READING'))
    expect(captureError(() => meter.freshAt())).toEqual(invalidInput('INVALID_CLOCK_READING'))
  })

  it('rejects a capacity that is not a positive safe integer', () => {
    const time = scriptedClock(1_500)

    expect(
      captureError(() => fixedWindowRateLimiter({ capacity: 0, windowDuration: 1_000, clock: time.clock })),
    ).toEqual(invalidInput('INVALID_CAPACITY'))
  })

  it('rejects a capacity and window whose product would stop being exact', () => {
    const time = scriptedClock(1_500)

    expect(
      captureError(() =>
        fixedWindowRateLimiter({ capacity: 1_000_000_000, windowDuration: ONE_DAY, clock: time.clock }),
      ),
    ).toEqual(invalidInput('PARAMETERS_TOO_LARGE'))
  })

  it('admits the same take exactly at retryAfter and denies it one millisecond earlier', () => {
    const cases = [
      { capacity: 1, windowDuration: 1_000, reading: 1_500 },
      { capacity: 3, windowDuration: 250, reading: 700 },
      { capacity: 2, windowDuration: 7, reading: 0 },
    ]

    for (const { capacity, windowDuration, reading } of cases) {
      const retryAfter = retryAfterOf(decideAt(capacity, windowDuration, reading, reading))

      expect(retryAfter).toBeGreaterThan(0)
      expect(decideAt(capacity, windowDuration, reading, reading + retryAfter)).toEqual({ outcome: 'allowed' })
      expect(decideAt(capacity, windowDuration, reading, reading + retryAfter - 1)).toEqual({
        outcome: 'denied',
        retryAfter: 1,
      })
    }
  })

  it('names, for every window on the grid, the boundary it will deny until', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.integer({ min: 1, max: 64 }),
        fc.integer({ min: 0, max: 10_000 }),
        (capacity, windowDuration, reading) => {
          const retryAfter = retryAfterOf(decideAt(capacity, windowDuration, reading, reading))

          expect(decideAt(capacity, windowDuration, reading, reading + retryAfter)).toEqual({ outcome: 'allowed' })
          expect(decideAt(capacity, windowDuration, reading, reading + retryAfter - 1).outcome).toBe('denied')
        },
      ),
      { numRuns: 200 },
    )
  })
})
