import assert from 'node:assert/strict'
import { splitmix32 } from 'knotkit/prng'
import { arrivalSchedules, scriptedClock } from 'knotkit/testing'
import fc from 'fast-check'
import { describe, it } from 'vitest'
import {
  __RATE_LIMITER_LAYOUTS,
  RATE_LIMITER_KINDS,
  type RateLimiterKind,
  type RateLimiterParametersByKind,
  type RateMeter,
} from '../../src'
import { type Admission, mostWeightInWindow, weightInGridWindow, weightInWindow } from './helpers/exact-log'

const WINDOW_DURATION = 1_000
const CAPACITY = 10
const REFILL_AMOUNT = 5
const COUNT = 32

/** One replayable reading, so a probe can rewind for a second meter without the first one's clamp interfering. */
interface ScriptedTime {
  readonly clock: () => number
  readonly set: (reading: number) => void
}

function buildMeter<K extends RateLimiterKind>(kind: K, clock: () => number): RateMeter {
  const parameters: RateLimiterParametersByKind = {
    'fixed-window': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock },
    'sliding-window-log': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock },
    'sliding-window-counter': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock },
    'token-bucket': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, refillAmount: REFILL_AMOUNT, clock },
  }

  return __RATE_LIMITER_LAYOUTS[kind](parameters[kind])
}

/** Replay `arrivals` through a fresh meter of `kind` and return what it admitted, in order. */
function replay(
  kind: RateLimiterKind,
  time: ScriptedTime,
  arrivals: readonly { readonly at: number; readonly weight: number }[],
): Admission[] {
  const meter = buildMeter(kind, time.clock)
  const admitted: Admission[] = []

  for (const arrival of arrivals) {
    time.set(arrival.at)

    if (meter.take(arrival.weight).outcome === 'allowed') {
      admitted.push({ at: arrival.at, weight: arrival.weight })
    }
  }

  return admitted
}

/**
 * Check `admitted` against the bound `kind` promises for every trailing window.
 *
 * The trailing window ending at `edge` always ends on an admission, so those edges are the only ones that matter.
 * For the sliding-window counter, `previous` is the weight the log holds in the grid window before the one `edge`
 * falls in, which is exactly what that kind's previous counter holds at that moment.
 */
function assertBound(kind: RateLimiterKind, admitted: readonly Admission[]): void {
  for (const admission of admitted) {
    const held = weightInWindow(admitted, admission.at, WINDOW_DURATION)

    switch (kind) {
      case 'fixed-window':
        assert.ok(held <= 2 * CAPACITY, `fixed-window held ${held} against ${2 * CAPACITY} at ${admission.at}`)
        break
      case 'sliding-window-log':
        assert.ok(held <= CAPACITY, `sliding-window-log held ${held} against ${CAPACITY} at ${admission.at}`)
        break
      case 'sliding-window-counter': {
        const index = Math.floor(admission.at / WINDOW_DURATION)
        const elapsed = admission.at - index * WINDOW_DURATION
        const previous = weightInGridWindow(admitted, (index - 1) * WINDOW_DURATION, WINDOW_DURATION)

        // capacity plus the previous window's weight times the elapsed fraction, by cross multiplication.
        assert.ok(
          held * WINDOW_DURATION <= CAPACITY * WINDOW_DURATION + previous * elapsed,
          `sliding-window-counter held ${held} at ${admission.at} with previous ${previous} and elapsed ${elapsed}`,
        )
        break
      }
      case 'token-bucket':
        assert.ok(
          held <= CAPACITY + REFILL_AMOUNT,
          `token-bucket held ${held} against ${CAPACITY + REFILL_AMOUNT} at ${admission.at}`,
        )
        break
    }
  }
}

// A stream, not a handful of draws: the corpus' poisson shape takes one draw per
// gap, so a short script would spend most of the schedule on the one-millisecond
// floor and never reach a window boundary.
const corpus = arrivalSchedules({
  source: splitmix32(20_261_123),
  capacity: CAPACITY,
  windowDuration: WINDOW_DURATION,
  count: COUNT,
})

const gaps = fc.array(
  fc.record({
    gap: fc.integer({ min: 0, max: WINDOW_DURATION }),
    weight: fc.integer({ min: 1, max: CAPACITY }),
  }),
  { minLength: 1, maxLength: 60 },
)

function arrive(steps: readonly { readonly gap: number; readonly weight: number }[]) {
  let at = 0

  return steps.map((step) => {
    at += step.gap

    return { at, weight: step.weight }
  })
}

describe('worst-case bounds', () => {
  for (const kind of RATE_LIMITER_KINDS) {
    it(`${kind} stays within its trailing-window bound on every arrival schedule`, () => {
      for (const [schedule, arrivals] of Object.entries(corpus)) {
        const admitted = replay(kind, scriptedClock(), arrivals)

        assertBound(kind, admitted)
        assert.ok(admitted.length <= arrivals.length, `${kind}/${schedule} admitted more than it was offered`)
      }
    })

    it(`${kind} stays within its trailing-window bound on generated schedules`, () => {
      fc.assert(
        fc.property(gaps, (steps) => {
          assertBound(kind, replay(kind, scriptedClock(), arrive(steps)))
        }),
      )
    })

    it(`${kind} names the least wait that makes the same take succeed`, () => {
      fc.assert(
        fc.property(gaps, fc.integer({ min: 1, max: CAPACITY }), (steps, weight) => {
          const arrivals = arrive(steps)
          const now = arrivals.at(-1)!.at

          const spend = scriptedClock()
          const meter = buildMeter(kind, spend.clock)

          for (const arrival of arrivals) {
            spend.set(arrival.at)
            meter.take(arrival.weight)
          }

          const denied = meter.take(weight)

          if (denied.outcome !== 'denied') {
            return
          }

          assert.ok(denied.retryAfter >= 1, `${kind} reported ${denied.retryAfter}`)

          // A take at the named instant succeeds, and one millisecond earlier does
          // not. Each probe replays the schedule on its own clock, because a meter
          // only ever moves forward.
          const onTime = scriptedClock()
          const timed = buildMeter(kind, onTime.clock)

          for (const arrival of arrivals) {
            onTime.set(arrival.at)
            timed.take(arrival.weight)
          }

          onTime.set(now + denied.retryAfter)
          assert.equal(timed.take(weight).outcome, 'allowed', `${kind} denies at now + ${denied.retryAfter}`)

          const early = scriptedClock()
          const earlyMeter = buildMeter(kind, early.clock)

          for (const arrival of arrivals) {
            early.set(arrival.at)
            earlyMeter.take(arrival.weight)
          }

          early.set(now + denied.retryAfter - 1)
          assert.notEqual(
            earlyMeter.take(weight).outcome,
            'allowed',
            `${kind} admits at now + ${denied.retryAfter} - 1`,
          )
        }),
      )
    })
  }
})

describe('the schedule that reaches each bound', () => {
  it('fixed-window reaches twice the capacity on the boundary burst', () => {
    const admitted = replay('fixed-window', scriptedClock(), corpus['boundary-burst'])

    assert.equal(mostWeightInWindow(admitted, WINDOW_DURATION), 2 * CAPACITY)
  })

  it('sliding-window-counter reaches capacity plus nine on the end-of-previous-window burst', () => {
    const admitted = replay('sliding-window-counter', scriptedClock(), corpus['end-of-previous-window'])

    assert.equal(mostWeightInWindow(admitted, WINDOW_DURATION), CAPACITY + 9)
  })

  it('sliding-window-log reaches exactly the capacity on the boundary burst', () => {
    const admitted = replay('sliding-window-log', scriptedClock(), corpus['boundary-burst'])

    assert.equal(mostWeightInWindow(admitted, WINDOW_DURATION), CAPACITY)
  })

  it('token-bucket admits exactly the refill amount in the window after a full burst', () => {
    const admitted = replay('token-bucket', scriptedClock(), corpus['end-of-previous-window'])
    const laterWindow = admitted.filter(
      (admission) => admission.at >= WINDOW_DURATION && admission.at < 2 * WINDOW_DURATION,
    )

    assert.equal(
      laterWindow.reduce((weight, admission) => weight + admission.weight, 0),
      REFILL_AMOUNT,
      'the bucket admitted more than its refill amount once its burst was spent',
    )
  })
})
