import type { Clock } from 'knotkit/cache'
import { scriptedClock } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import {
  fixedWindowRateLimiter,
  keyedRateLimitTable,
  type KeyedRateLimitTable,
  type KeyedTableFullChoice,
  type RateLimitDecision,
  type RateMeter,
} from '../../src'
import { captureError, INVALID_WEIGHTS, invalidInput } from './helpers/harness'

/**
 * A meter that spends nothing and claims to be fresh at every instant.
 *
 * The table takes that report at its word and forgets the key on the next
 * full-table request, which is the trust boundary the table documents.
 */
const alwaysFresh = (): RateMeter => ({
  kind: 'custom',
  capacity: 1,
  take: (): RateLimitDecision => ({ outcome: 'allowed' }),
  peek: (): RateLimitDecision => ({ outcome: 'allowed' }),
  freshAt: (): number => 0,
})

/** A table over one-key-wide fixed windows, which makes every scenario below legible. */
function fixedWindowTable(
  clock: Clock,
  maxKeyCount: number,
  whenFull: KeyedTableFullChoice = 'refuse',
  capacity = 1,
): KeyedRateLimitTable<string> {
  return keyedRateLimitTable<string>({
    maxKeyCount,
    whenFull,
    clock,
    meter: (meterClock) => fixedWindowRateLimiter({ capacity, windowDuration: 1_000, clock: meterClock }),
  })
}

describe('keyedRateLimitTable', () => {
  it('tracks one meter per key and reports how many it holds', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 10)

    expect(table.size).toBe(0)
    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })
    table.take('b', 1)

    expect(table.size).toBe(2)
    expect(table.maxKeyCount).toBe(10)
  })

  it('refuses a new key in refuse mode for as long as the only key is in debt, and leaves it untouched', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 1)

    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })

    for (const elapsed of [0, 100, 500, 999]) {
      time.set(elapsed)

      expect(table.take('b', 1)).toEqual({ outcome: 'refused' })
      expect(table.size).toBe(1)
    }

    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 1 })
  })

  it('admits a new key untracked in allow-untracked mode, without spending the holding key', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 1, 'allow-untracked')

    table.take('a', 1)

    expect(table.take('b', 1)).toEqual({ outcome: 'allowed', untracked: true })
    expect(table.size).toBe(1)
    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
  })

  it('forgets a key once its meter is fresh and gives the room to a new key', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 1)

    table.take('a', 1)
    time.advance(1_000)

    expect(table.take('b', 1)).toEqual({ outcome: 'allowed', untracked: false })
    expect(table.size).toBe(1)
    // `a` was dropped and `b` now holds the only slot, so `a` is the refused one.
    expect(table.take('a', 1)).toEqual({ outcome: 'refused' })
  })

  it('answers a weight that can never fit before its own key bound', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 1, 'allow-untracked', 2)

    table.take('a', 2)

    expect(table.take('b', 3)).toEqual({ outcome: 'never-fits' })
    expect(table.size).toBe(1)
  })

  it('rejects a weight that is not a positive safe integer before touching the table', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 1)

    for (const weight of INVALID_WEIGHTS) {
      expect(() => table.take('a', weight)).toThrowError(invalidInput('INVALID_WEIGHT'))
    }

    expect(table.size).toBe(0)
  })

  it('answers a peek for an absent key from a fresh meter and adds no key', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 1)

    table.take('a', 1)

    expect(table.peek('b', 1)).toEqual({ outcome: 'allowed', untracked: false })
    expect(table.size).toBe(1)
  })

  it('reports the decision the key would get without spending it', () => {
    const time = scriptedClock()
    const table = fixedWindowTable(time.clock, 2)

    table.take('a', 1)

    expect(table.peek('a', 1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
  })

  it('keeps a key forgettable when its freshness check fails on the clock while making room', () => {
    const time = scriptedClock()
    const { table, clockFails } = tableWithFailingFreshness(time.clock)

    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })
    time.set(1_000)
    clockFails(true)

    expect(() => table.take('b', 1)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
    expect(table.size).toBe(1)

    clockFails(false)

    expect(table.take('b', 1)).toEqual({ outcome: 'allowed', untracked: false })
    expect(table.size).toBe(1)
  })

  it('records nothing for a new key whose freshness check fails on the clock after its spend', () => {
    const time = scriptedClock()
    const { table, clockFails } = tableWithFailingFreshness(time.clock)

    clockFails(true)

    expect(() => table.take('a', 1)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
    expect(table.size).toBe(0)

    clockFails(false)

    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })
    time.set(1_000)
    expect(table.take('b', 1)).toEqual({ outcome: 'allowed', untracked: false })
    expect(table.size).toBe(1)
  })

  it('requires a table-full choice at construction', () => {
    const time = scriptedClock()
    const error = captureError(() =>
      keyedRateLimitTable<string>({
        maxKeyCount: 1,
        clock: time.clock,
        meter: (clock: Clock) => fixedWindowRateLimiter({ capacity: 1, windowDuration: 1_000, clock }),
      } as unknown as Parameters<typeof keyedRateLimitTable<string>>[0]),
    )

    expect(error).toEqual(invalidInput('INVALID_WHEN_FULL'))
  })

  it('rejects a key bound that is not a positive safe integer', () => {
    const time = scriptedClock()

    expect(() => fixedWindowTable(time.clock, 0)).toThrowError(invalidInput('INVALID_MAX_KEY_COUNT'))
  })

  it('accepts a custom meter and trusts the freshness it reports', () => {
    const time = scriptedClock()
    const table = keyedRateLimitTable<string>({
      maxKeyCount: 1,
      whenFull: 'refuse',
      clock: time.clock,
      meter: alwaysFresh,
    })

    table.take('a', 1)

    expect(table.take('b', 1)).toEqual({ outcome: 'allowed', untracked: false })
    expect(table.size).toBe(1)
  })

  it('combines two limits into one custom meter that debits neither when one denies', () => {
    const time = scriptedClock()
    const table = twoLimitTable(time.clock)

    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })
    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })
    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 1_000 })

    time.set(1_000)
    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })
    time.set(2_000)
    expect(table.take('a', 1)).toEqual({ outcome: 'allowed', untracked: false })
    time.set(3_000)
    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 7_000 })
  })

  it('reports the larger retryAfter when both limits of a custom meter deny', () => {
    const time = scriptedClock()
    const table = twoLimitTable(time.clock, { requests: 2, requestWindow: 10_000, tokens: 2, tokenWindow: 1_000 })

    table.take('a', 1)
    table.take('a', 1)

    // The request window has 10 s left, the token window 1 s, so the answer is
    // the longest wait that clears both.
    expect(table.take('a', 1)).toEqual({ outcome: 'denied', retryAfter: 10_000 })
  })
})

/**
 * A table of one-key room over capacity-1 fixed windows whose meters read the
 * clock through a switch that only a freshness check trips.
 */
function tableWithFailingFreshness(clock: Clock): {
  readonly table: KeyedRateLimitTable<string>
  readonly clockFails: (fails: boolean) => void
} {
  let freshnessClockFails = false
  const table = keyedRateLimitTable<string>({
    maxKeyCount: 1,
    whenFull: 'refuse',
    clock,
    meter: (meterClock) => {
      let checkingFreshness = false
      const meter = fixedWindowRateLimiter({
        capacity: 1,
        windowDuration: 1_000,
        clock: () => (checkingFreshness && freshnessClockFails ? Number.POSITIVE_INFINITY : meterClock()),
      })

      return {
        ...meter,
        freshAt: (): number => {
          checkingFreshness = true

          try {
            return meter.freshAt()
          } finally {
            checkingFreshness = false
          }
        },
      }
    },
  })

  return {
    table,
    clockFails: (fails: boolean): void => {
      freshnessClockFails = fails
    },
  }
}

/**
 * The two-limits recipe: requests per long window plus tokens per short one, as
 * one meter that peeks both, takes both only when both allow, and reports the
 * longer wait when either denies.
 */
function twoLimitTable(
  clock: Clock,
  options: { requests: number; requestWindow: number; tokens: number; tokenWindow: number } = {
    requests: 3,
    requestWindow: 10_000,
    tokens: 1,
    tokenWindow: 1_000,
  },
): KeyedRateLimitTable<string> {
  const { requests, requestWindow, tokens, tokenWindow } = options

  return keyedRateLimitTable<string>({
    maxKeyCount: 8,
    whenFull: 'refuse',
    clock,
    meter: (meterClock) => {
      const requestLimit = fixedWindowRateLimiter({
        capacity: requests,
        windowDuration: requestWindow,
        clock: meterClock,
      })
      const tokenLimit = fixedWindowRateLimiter({ capacity: tokens, windowDuration: tokenWindow, clock: meterClock })
      const decide = (weight: number, spend: boolean): RateLimitDecision => {
        const billed = requestLimit.peek(weight)
        const spent = tokenLimit.peek(weight)

        if (billed.outcome === 'never-fits' || spent.outcome === 'never-fits') {
          return { outcome: 'never-fits' }
        }

        const denials = [billed, spent].filter((decision) => decision.outcome === 'denied')

        if (denials.length > 0) {
          const retryAfter = Math.max(
            ...denials.map((decision) => (decision.outcome === 'denied' ? decision.retryAfter : 0)),
          )

          return { outcome: 'denied', retryAfter }
        }

        if (spend) {
          requestLimit.take(weight)
          tokenLimit.take(weight)
        }

        return { outcome: 'allowed' }
      }

      return {
        kind: 'custom',
        capacity: Math.min(requests, tokens),
        take: (weight: number): RateLimitDecision => decide(weight, true),
        peek: (weight: number): RateLimitDecision => decide(weight, false),
        freshAt: (): number => Math.max(requestLimit.freshAt(), tokenLimit.freshAt()),
      }
    },
  })
}
