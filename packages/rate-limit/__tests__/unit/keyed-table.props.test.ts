import assert from 'node:assert/strict'
import fc from 'fast-check'
import { layoutRows, scriptedClock } from 'knotkit/testing'
import { describe, it } from 'bun:test'
import {
  __RATE_LIMITER_LAYOUTS,
  keyedRateLimitTable,
  type KeyedRateLimitTable,
  type KeyedTableDecision,
  RATE_LIMITER_KINDS,
  type RateMeter,
  type TokenBucketOptions,
} from '../../src'

const WINDOW_DURATION = 1_000
const CAPACITY = 2
const REFILL_AMOUNT = 1
const KEYS = ['a', 'b', 'c'] as const
const KEY_COUNT = KEYS.length

interface Request {
  /** The reading the clock is set to before the request, which may go backwards. */
  readonly time: number
  readonly key: string
  readonly weight: number
}

function tableOver(
  create: (options: TokenBucketOptions) => RateMeter,
  clock: () => number,
  maxKeyCount: number,
): KeyedRateLimitTable<string> {
  return keyedRateLimitTable<string>({
    maxKeyCount,
    whenFull: 'refuse',
    clock,
    meter: (meterClock) =>
      create({ capacity: CAPACITY, windowDuration: WINDOW_DURATION, refillAmount: REFILL_AMOUNT, clock: meterClock }),
  })
}

const requests = fc
  .array(
    fc.record({
      advance: fc.integer({ min: -100, max: 400 }),
      key: fc.constantFrom(...KEYS),
      weight: fc.integer({ min: 1, max: CAPACITY }),
    }),
    { minLength: 1, maxLength: 60 },
  )
  .map((steps): readonly Request[] => {
    let time = 0

    return steps.map(({ advance, key, weight }) => {
      time = Math.max(0, time + advance)

      return { time, key, weight }
    })
  })

describe.each(layoutRows(RATE_LIMITER_KINDS, __RATE_LIMITER_LAYOUTS))(
  'keyedRateLimitTable over %s',
  (_kind, create) => {
    it('makes the same decisions as a table that never forgets, for every request it does not refuse', () => {
      fc.assert(
        fc.property(requests, (schedule: readonly Request[]) => {
          // Two keys of room for three clients, so the bounded table must forget
          // fresh keys to keep going, and the backward steps in the schedule are
          // what would let a forgotten key restart its window.
          const boundedTime = scriptedClock()
          const unboundedTime = scriptedClock()
          const bounded = tableOver(create, boundedTime.clock, KEY_COUNT - 1)
          const unbounded = tableOver(create, unboundedTime.clock, KEY_COUNT)

          for (const request of schedule) {
            boundedTime.set(request.time)
            unboundedTime.set(request.time)

            const got: KeyedTableDecision = bounded.take(request.key, request.weight)

            assert.ok(bounded.size <= KEY_COUNT - 1)

            if (got.outcome === 'refused') {
              unbounded.peek(request.key, request.weight)
            } else {
              assert.deepEqual(got, unbounded.take(request.key, request.weight))
            }
          }
        }),
        { numRuns: 1000 },
      )
    })

    it('never refuses a request when it has room for every client', () => {
      fc.assert(
        fc.property(requests, (schedule: readonly Request[]) => {
          const time = scriptedClock()
          const table = tableOver(create, time.clock, KEY_COUNT)

          for (const request of schedule) {
            time.set(request.time)

            const decision = table.take(request.key, request.weight)

            assert.notEqual(decision.outcome, 'refused')
            assert.equal(decision.outcome === 'allowed' ? decision.untracked : false, false)
          }

          assert.ok(table.size <= KEY_COUNT)
        }),
      )
    })
  },
)
