import assert from 'node:assert/strict'
import { splitmix32 } from 'knotkit/prng'
import { type Arrival, arrivalSchedules, layoutRows, type ScriptedClock, scriptedClock } from 'knotkit/testing'
import fc from 'fast-check'
import { describe, it } from 'bun:test'
import { __RATE_LIMITER_LAYOUTS, RATE_LIMITER_KINDS, type RateLimiterKind, type RateMeter } from '../../src'
import { type Admission, mostWeightInWindow, weightInGridWindow, weightInWindow } from './helpers/exact-log'
import { buildMeter } from './helpers/presets'
import { referenceTwoWindowCounter } from './helpers/window-references'

const WINDOW_DURATION = 1_000
const CAPACITY = 10
const REFILL_AMOUNT = 5
const COUNT = 32
const SHAPE = { capacity: CAPACITY, windowDuration: WINDOW_DURATION, refillAmount: REFILL_AMOUNT }

const rows = layoutRows(RATE_LIMITER_KINDS, __RATE_LIMITER_LAYOUTS)

interface Replayed {
  readonly meter: RateMeter
  readonly time: ScriptedClock
  readonly admitted: readonly Admission[]
}

function replay(kind: RateLimiterKind, arrivals: readonly Arrival[]): Replayed {
  const time = scriptedClock()
  const meter = buildMeter(kind, SHAPE, time.clock)
  const admitted: Admission[] = []

  for (const arrival of arrivals) {
    time.set(arrival.at)

    if (meter.take(arrival.weight).outcome === 'allowed') {
      admitted.push({ at: arrival.at, weight: arrival.weight })
    }
  }

  return { meter, time, admitted }
}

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
        const scaledBound = CAPACITY * WINDOW_DURATION + previous * elapsed

        assert.ok(
          held * WINDOW_DURATION <= scaledBound,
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

function arrive(steps: readonly { readonly gap: number; readonly weight: number }[]): Arrival[] {
  let at = 0

  return steps.map((step) => {
    at += step.gap

    return { at, weight: step.weight }
  })
}

describe('__RATE_LIMITER_LAYOUTS', () => {
  it('replays a poisson schedule that reaches past one window', () => {
    const lastArrival = corpus.poisson.at(-1)!.at

    assert.ok(lastArrival > WINDOW_DURATION, `poisson ends at ${lastArrival}`)
  })

  for (const [kind] of rows) {
    it(`${kind} stays within its trailing-window bound on every arrival schedule`, () => {
      for (const arrivals of Object.values(corpus)) {
        assertBound(kind, replay(kind, arrivals).admitted)
      }
    })

    it(`${kind} stays within its trailing-window bound on generated schedules`, () => {
      fc.assert(
        fc.property(gaps, (steps) => {
          assertBound(kind, replay(kind, arrive(steps)).admitted)
        }),
      )
    })

    it(`${kind} names the least wait that makes the same take succeed`, () => {
      fc.assert(
        fc.property(gaps, fc.integer({ min: 1, max: CAPACITY }), (steps, weight) => {
          const arrivals = arrive(steps)
          const now = arrivals.at(-1)!.at
          const denied = replay(kind, arrivals).meter.take(weight)

          if (denied.outcome !== 'denied') {
            return
          }

          assert.ok(denied.retryAfter >= 1, `${kind} reported ${denied.retryAfter}`)

          const onTime = replay(kind, arrivals)

          onTime.time.set(now + denied.retryAfter)
          assert.equal(onTime.meter.take(weight).outcome, 'allowed', `${kind} denies at now + ${denied.retryAfter}`)

          const early = replay(kind, arrivals)

          early.time.set(now + denied.retryAfter - 1)
          assert.deepEqual(
            early.meter.take(weight),
            { outcome: 'denied', retryAfter: 1 },
            `${kind} does not deny for exactly one millisecond at now + ${denied.retryAfter} - 1`,
          )
        }),
      )
    })

    it(`${kind} answers every weight as a fresh meter does from the instant it reports fresh`, () => {
      fc.assert(
        fc.property(gaps, (steps) => {
          const arrivals = arrive(steps)
          const { meter, time } = replay(kind, arrivals)
          const freshAt = Math.max(meter.freshAt(), arrivals.at(-1)!.at)
          const fresh = buildMeter(kind, SHAPE, () => freshAt)

          time.set(freshAt)

          for (let weight = 1; weight <= CAPACITY; weight += 1) {
            assert.deepEqual(meter.peek(weight), fresh.peek(weight), `${kind} peek(${weight}) at ${freshAt}`)
          }
        }),
      )
    })
  }

  it('sliding-window-counter reports a fresh instant no earlier than the first reading that admits its whole capacity', () => {
    fc.assert(
      fc.property(gaps, (steps) => {
        const arrivals = arrive(steps)
        const now = arrivals.at(-1)!.at
        const { meter } = replay('sliding-window-counter', arrivals)
        const reference = referenceTwoWindowCounter(CAPACITY, WINDOW_DURATION)

        for (const arrival of arrivals) {
          reference.take(arrival.at, arrival.weight)
        }

        const admitsCapacityAt =
          reference.peek(now, CAPACITY).outcome === 'allowed' ? now : now + reference.leastWait(now, CAPACITY)

        assert.ok(
          meter.freshAt() >= admitsCapacityAt,
          `sliding-window-counter reported ${meter.freshAt()} before ${admitsCapacityAt}`,
        )
      }),
    )
  })

  it('fixed-window reaches twice the capacity on the boundary burst', () => {
    const { admitted } = replay('fixed-window', corpus['boundary-burst'])

    assert.equal(mostWeightInWindow(admitted, WINDOW_DURATION), 2 * CAPACITY)
  })

  it('sliding-window-counter reaches capacity plus nine on the end-of-previous-window burst', () => {
    const { admitted } = replay('sliding-window-counter', corpus['end-of-previous-window'])

    assert.equal(mostWeightInWindow(admitted, WINDOW_DURATION), CAPACITY + 9)
  })

  it('sliding-window-log reaches exactly the capacity on the boundary burst', () => {
    const { admitted } = replay('sliding-window-log', corpus['boundary-burst'])

    assert.equal(mostWeightInWindow(admitted, WINDOW_DURATION), CAPACITY)
  })

  it('token-bucket admits exactly the refill amount in the window after a full burst', () => {
    const { admitted } = replay('token-bucket', corpus['end-of-previous-window'])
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
