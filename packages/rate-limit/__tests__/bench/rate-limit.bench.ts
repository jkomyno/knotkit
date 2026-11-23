import { benchmarkSink, scriptedClock } from 'knotkit/testing'
import { assert, describe, test } from 'vitest'
import {
  __RATE_LIMITER_LAYOUTS,
  fixedWindowRateLimiter,
  keyedRateLimitTable,
  RATE_LIMITER_KINDS,
  type RateLimiterKind,
  type RateLimiterParametersByKind,
  type RateMeter,
} from '../../src'

const sink = benchmarkSink()

const BENCH_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const DECISIONS = 100_000
const CAPACITY = 100
const WINDOW_DURATION = 60_000

/** One positive integer weight per decision, cycling so the meters both admit and deny. */
function weights(decisions: number): Int32Array {
  const generated = new Int32Array(decisions)

  for (let index = 0; index < decisions; index += 1) {
    generated[index] = (index % CAPACITY) + 1
  }

  return generated
}

const WEIGHTS = weights(DECISIONS)

/** Build one kind from the options row that kind declares. */
function buildMeter<K extends RateLimiterKind>(kind: K, clock: () => number): RateMeter {
  const presets: RateLimiterParametersByKind = {
    'fixed-window': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock },
    'sliding-window-log': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock },
    'sliding-window-counter': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock },
    'token-bucket': { capacity: CAPACITY, windowDuration: WINDOW_DURATION, refillAmount: CAPACITY, clock },
  }

  return __RATE_LIMITER_LAYOUTS[kind](presets[kind])
}

for (const kind of RATE_LIMITER_KINDS) {
  describe(`take (kind = ${kind}, decisions = ${DECISIONS.toLocaleString()})`, () => {
    test('one meter over a rising clock', async ({ bench }) => {
      const time = scriptedClock()
      const meter = buildMeter(kind, time.clock)

      // Guard the timed body against measuring nothing: a meter that refuses its
      // first unit would spend the whole run on denials.
      assert.equal(buildMeter(kind, () => 0).take(1).outcome, 'allowed', `${kind} denies its first unit`)

      await bench(`take`, () => {
        let allowed = 0

        for (let index = 0; index < DECISIONS; index += 1) {
          time.set(index)
          allowed += meter.take(WEIGHTS[index]!).outcome === 'allowed' ? 1 : 0
        }

        sink[0] = allowed
      }).run(BENCH_OPTIONS)
    })
  })
}

describe(`take (kind = fixed-window, clients = ${CAPACITY.toLocaleString()}, decisions = ${DECISIONS.toLocaleString()})`, () => {
  test('keyed table versus a naive Map of fixed-window counters', async ({ bench }) => {
    const time = scriptedClock()
    const table = keyedRateLimitTable<number>({
      maxKeyCount: 2 * CAPACITY,
      whenFull: 'allow-untracked',
      clock: time.clock,
      meter: (clock) => fixedWindowRateLimiter({ capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock }),
    })

    // The baseline a server builder writes today: one entry per client, reset by
    // comparing window indexes, growing with every client ever seen.
    const counters = new Map<number, { windowIndex: number; used: number }>()

    const naiveTake = (client: number, weight: number): boolean => {
      const windowIndex = Math.floor(time.clock() / WINDOW_DURATION)
      const counter = counters.get(client)

      if (counter === undefined || counter.windowIndex < windowIndex) {
        counters.set(client, { windowIndex, used: weight })

        return true
      }

      if (counter.used + weight > CAPACITY) {
        return false
      }

      counter.used += weight

      return true
    }

    const runTable = (): number => {
      let allowed = 0

      for (let index = 0; index < DECISIONS; index += 1) {
        time.set(index)
        allowed += table.take(index % CAPACITY, WEIGHTS[index]!).outcome === 'allowed' ? 1 : 0
      }

      return allowed
    }

    const runNaive = (): number => {
      let allowed = 0

      for (let index = 0; index < DECISIONS; index += 1) {
        time.set(index)
        allowed += naiveTake(index % CAPACITY, WEIGHTS[index]!) ? 1 : 0
      }

      return allowed
    }

    // Both sides decide the same schedule before either is timed: the table is
    // the same fixed window with a bound no client here reaches, plus the weight
    // check and the clamp that schedule never exercises.
    assert.equal(runTable(), runNaive(), 'the table and the baseline disagree on the schedule')
    assert.equal(table.size, CAPACITY)
    assert.equal(counters.size, CAPACITY)

    await bench.compare(
      bench('Map of counters', () => {
        sink[0] = runNaive()
      }),
      bench('keyedRateLimitTable', () => {
        sink[0] = runTable()
      }),
      BENCH_OPTIONS,
    )
  })
})
