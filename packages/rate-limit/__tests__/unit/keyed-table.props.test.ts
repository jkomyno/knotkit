import assert from 'node:assert/strict'
import fc from 'fast-check'
import { scriptedClock } from 'knotkit/testing'
import { describe, it } from 'vitest'
import {
  fixedWindowRateLimiter,
  keyedRateLimitTable,
  type KeyedRateLimitTable,
  type KeyedTableDecision,
} from '../../src'

const WINDOW_DURATION = 1_000
const CAPACITY = 2
const KEYS = ['a', 'b', 'c'] as const
const KEY_COUNT = KEYS.length

interface Request {
  /** The reading the clock is set to before the request, which may go backwards. */
  readonly time: number
  readonly key: string
  readonly weight: number
}

function tableOver(clock: () => number, maxKeyCount: number): KeyedRateLimitTable<string> {
  return keyedRateLimitTable<string>({
    maxKeyCount,
    whenFull: 'refuse',
    clock,
    meter: (meterClock) =>
      fixedWindowRateLimiter({ capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock: meterClock }),
  })
}

const requests = fc.array(
  fc.record({
    time: fc.integer({ min: 0, max: 4 * WINDOW_DURATION }),
    key: fc.constantFrom(...KEYS),
    weight: fc.integer({ min: 1, max: CAPACITY }),
  }),
  { minLength: 1, maxLength: 40 },
)

describe('keyedRateLimitTable', () => {
  it('makes the same decisions as a table that never forgets, until it has to refuse', () => {
    fc.assert(
      fc.property(requests, (schedule: readonly Request[]) => {
        // Two keys of room for three clients, so the bounded table must forget
        // fresh keys to keep going, and the backward steps in the schedule are
        // what would let a forgotten key restart its window.
        const boundedTime = scriptedClock()
        const unboundedTime = scriptedClock()
        const bounded = tableOver(boundedTime.clock, KEY_COUNT - 1)
        const unbounded = tableOver(unboundedTime.clock, KEY_COUNT)

        for (const request of schedule) {
          boundedTime.set(request.time)
          unboundedTime.set(request.time)

          const got: KeyedTableDecision = bounded.take(request.key, request.weight)
          const want = unbounded.take(request.key, request.weight)

          assert.ok(bounded.size <= KEY_COUNT - 1)

          if (got.outcome === 'refused') {
            // With no forgettable key the caller's table-full choice answers, and
            // the two tables' states diverge from here: the refused weight was
            // never recorded anywhere.
            return
          }

          assert.deepEqual(got, want)
        }
      }),
    )
  })

  it('never refuses a request when it has room for every client', () => {
    fc.assert(
      fc.property(requests, (schedule: readonly Request[]) => {
        const time = scriptedClock()
        const table = tableOver(time.clock, KEY_COUNT)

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
})
