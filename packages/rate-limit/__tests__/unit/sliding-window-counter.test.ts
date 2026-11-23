import assert from 'node:assert/strict'
import fc from 'fast-check'
import { type ScriptedClock, scriptedClock } from 'knotkit/testing'
import { describe, expect, it } from 'vitest'
import type { RateLimitDecision, RateMeter } from '../../src/rate-limit'
import { slidingWindowCounterRateLimiter } from '../../src/sliding-window-counter'
import { captureError, invalidInput } from './helpers/harness'

const ONE_DAY = 86_400_000

/** One take a meter is asked for, at one clamped reading. */
interface Take {
  readonly reading: number
  readonly weight: number
}

/** The wait a denial reports, or `NaN` when the decision was not a denial, so an assertion on it fails. */
function retryAfterOf(decision: RateLimitDecision): number {
  if (decision.outcome !== 'denied') {
    return Number.NaN
  }

  return decision.retryAfter
}

/** A fresh meter that took `history` in order, with the clock a later probe advances. */
function replay(
  capacity: number,
  windowDuration: number,
  history: readonly Take[],
): { readonly meter: RateMeter; readonly time: ScriptedClock } {
  const time = scriptedClock(0)
  const meter = slidingWindowCounterRateLimiter({ capacity, windowDuration, clock: time.clock })

  for (const { reading, weight } of history) {
    time.set(reading)
    meter.take(weight)
  }

  return { meter, time }
}

/** The decision a meter with this history reports for `probe`, which reads no earlier than the history does. */
function decideAt(capacity: number, windowDuration: number, history: readonly Take[], probe: Take): RateLimitDecision {
  const { meter, time } = replay(capacity, windowDuration, history)

  time.set(probe.reading)

  return meter.take(probe.weight)
}

describe('slidingWindowCounterRateLimiter', () => {
  it('admits one request per 100 ms while the weighted previous window decays', () => {
    const time = scriptedClock(999)
    const meter = slidingWindowCounterRateLimiter({ capacity: 10, windowDuration: 1_000, clock: time.clock })

    for (let take = 0; take < 10; take += 1) {
      expect(meter.take(1)).toEqual({ outcome: 'allowed' })
    }

    const admitted: number[] = []
    let deniedAt1099: RateLimitDecision | undefined

    for (let reading = 1_000; reading <= 1_900; reading += 1) {
      time.set(reading)

      const decision = meter.take(1)

      if (decision.outcome === 'allowed') {
        admitted.push(reading)
      } else if (reading === 1_099) {
        deniedAt1099 = decision
      }
    }

    expect(admitted).toEqual([1_100, 1_200, 1_300, 1_400, 1_500, 1_600, 1_700, 1_800, 1_900])
    expect(deniedAt1099).toEqual({ outcome: 'denied', retryAfter: 1 })
  })

  it('waits for the window after the next one when the current window cannot cover the weight', () => {
    const history: readonly Take[] = [{ reading: 1_200, weight: 5 }]

    expect(decideAt(10, 1_000, history, { reading: 1_200, weight: 10 })).toEqual({
      outcome: 'denied',
      retryAfter: 1_800,
    })
    expect(decideAt(10, 1_000, history, { reading: 2_999, weight: 10 })).toEqual({
      outcome: 'denied',
      retryAfter: 1,
    })
    expect(decideAt(10, 1_000, history, { reading: 3_000, weight: 10 })).toEqual({ outcome: 'allowed' })
  })

  it('answers peek as take would without spending the weight', () => {
    const time = scriptedClock(0)
    const meter = slidingWindowCounterRateLimiter({ capacity: 2, windowDuration: 1_000, clock: time.clock })

    expect(meter.peek(2)).toEqual({ outcome: 'allowed' })
    expect(meter.take(2)).toEqual({ outcome: 'allowed' })

    const denial = meter.take(1)

    expect(denial).toEqual({ outcome: 'denied', retryAfter: 1_500 })
    expect(meter.peek(1)).toEqual(denial)
  })

  it('admits the whole capacity at once and reports a weight above it as never fitting', () => {
    const time = scriptedClock(1_500)
    const meter = slidingWindowCounterRateLimiter({ capacity: 5, windowDuration: 1_000, clock: time.clock })

    const neverFits = meter.take(6)

    expect(neverFits).toEqual({ outcome: 'never-fits' })
    expect('retryAfter' in neverFits).toBe(false)
    expect(meter.take(5)).toEqual({ outcome: 'allowed' })
    expect(meter.take(6)).toEqual({ outcome: 'never-fits' })
    expect(meter.take(1)).toEqual({ outcome: 'denied', retryAfter: 700 })
  })

  it('reports the reading while both counters are empty and the start of the window after the next one otherwise', () => {
    const time = scriptedClock(1_200)
    const meter = slidingWindowCounterRateLimiter({ capacity: 5, windowDuration: 1_000, clock: time.clock })

    expect(meter.freshAt()).toBe(1_200)

    meter.take(5)

    expect(meter.freshAt()).toBe(3_000)

    time.set(3_000)

    expect(meter.freshAt()).toBe(3_000)
  })

  it('rejects a weight that is not a positive safe integer', () => {
    const time = scriptedClock(1_500)
    const meter = slidingWindowCounterRateLimiter({ capacity: 10, windowDuration: 1_000, clock: time.clock })

    for (const weight of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
      expect(captureError(() => meter.take(weight))).toEqual(invalidInput('INVALID_WEIGHT'))
      expect(captureError(() => meter.peek(weight))).toEqual(invalidInput('INVALID_WEIGHT'))
    }
  })

  it('rejects a clock that returns a non-finite reading', () => {
    const meter = slidingWindowCounterRateLimiter({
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
      captureError(() => slidingWindowCounterRateLimiter({ capacity: 0, windowDuration: 1_000, clock: time.clock })),
    ).toEqual(invalidInput('INVALID_CAPACITY'))
  })

  it('rejects a capacity and window whose product would stop being exact', () => {
    const time = scriptedClock(1_500)

    expect(
      captureError(() =>
        slidingWindowCounterRateLimiter({ capacity: 1_000_000_000, windowDuration: ONE_DAY, clock: time.clock }),
      ),
    ).toEqual(invalidInput('PARAMETERS_TOO_LARGE'))
  })

  it('admits the same take exactly at retryAfter and denies it one millisecond earlier', () => {
    const cases = [
      { capacity: 2, windowDuration: 1_000, history: [{ reading: 0, weight: 2 }], weight: 1 },
      { capacity: 10, windowDuration: 1_000, history: [{ reading: 1_200, weight: 5 }], weight: 10 },
      { capacity: 4, windowDuration: 9, history: [{ reading: 5, weight: 3 }], weight: 4 },
    ]

    for (const { capacity, windowDuration, history, weight } of cases) {
      const reading = history[history.length - 1]?.reading ?? 0
      const retryAfter = retryAfterOf(decideAt(capacity, windowDuration, history, { reading, weight }))

      expect(retryAfter).toBeGreaterThan(0)
      expect(decideAt(capacity, windowDuration, history, { reading: reading + retryAfter, weight })).toEqual({
        outcome: 'allowed',
      })
      expect(decideAt(capacity, windowDuration, history, { reading: reading + retryAfter - 1, weight }).outcome).toBe(
        'denied',
      )
    }
  })

  it('stops denying exactly when retryAfter has passed, whatever the traffic', () => {
    const traffic = fc
      .tuple(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 50 }))
      .chain(([capacity, windowDuration]) =>
        fc.tuple(
          fc.constant(capacity),
          fc.constant(windowDuration),
          fc.array(fc.tuple(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 1, max: capacity })), {
            maxLength: 10,
          }),
        ),
      )

    fc.assert(
      fc.property(traffic, ([capacity, windowDuration, steps]) => {
        const history: Take[] = []
        let reading = 0

        for (const [gap, weight] of steps) {
          reading += gap
          const probe: Take = { reading, weight }
          const decision = decideAt(capacity, windowDuration, history, probe)

          if (decision.outcome === 'denied') {
            const { retryAfter } = decision

            // A generated trail sometimes denies nothing, so these two checks are
            // assertions rather than expectations: the scenario tests above cover
            // each branch of the wait with a stated reading.
            assert.deepEqual(decideAt(capacity, windowDuration, history, { reading: reading + retryAfter, weight }), {
              outcome: 'allowed',
            })
            assert.equal(
              decideAt(capacity, windowDuration, history, { reading: reading + retryAfter - 1, weight }).outcome,
              'denied',
            )
          }

          history.push(probe)
        }
      }),
      { numRuns: 150 },
    )
  })
})
