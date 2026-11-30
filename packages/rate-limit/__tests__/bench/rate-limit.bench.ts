import { benchmarkSink, layoutRows, scriptedClock, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  __RATE_LIMITER_LAYOUTS,
  fixedWindowRateLimiter,
  keyedRateLimitTable,
  RATE_LIMITER_KINDS,
  type RateLimiterKind,
} from '../../src'
import { buildMeter } from '../unit/helpers/presets'

const benchmark = benchmarkTest(test)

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
const SHAPE = { capacity: CAPACITY, windowDuration: WINDOW_DURATION, refillAmount: CAPACITY }

function cyclingWeights(decisions: number): Int32Array {
  const generated = new Int32Array(decisions)

  for (let index = 0; index < decisions; index += 1) {
    generated[index] = (index % CAPACITY) + 1
  }

  return generated
}

const WEIGHTS = cyclingWeights(DECISIONS)

function assertMeterAdmits(kind: RateLimiterKind): void {
  assert.equal(buildMeter(kind, SHAPE, () => 0).take(1).outcome, 'allowed', `${kind} denies its first unit`)
}

function risingSchedule(set: (reading: number) => void): (decide: (index: number) => boolean) => number {
  let base = 0

  return (decide) => {
    let allowed = 0

    for (let index = 0; index < DECISIONS; index += 1) {
      set(base + index)
      allowed += decide(index) ? 1 : 0
    }

    base += DECISIONS

    return allowed
  }
}

for (const [kind] of layoutRows(RATE_LIMITER_KINDS, __RATE_LIMITER_LAYOUTS)) {
  describe(`take (kind = ${kind}, decisions = ${DECISIONS.toLocaleString()})`, () => {
    benchmark('one meter over a rising clock', async ({ bench }) => {
      const time = scriptedClock()
      const meter = buildMeter(kind, SHAPE, time.clock)
      const run = risingSchedule(time.set)

      assertMeterAdmits(kind)

      await bench(`take`, () => {
        sink[0] = run((index) => meter.take(WEIGHTS[index]!).outcome === 'allowed')
      }).run(BENCH_OPTIONS)
    })
  })
}

describe(`take (kind = fixed-window, clients = ${CAPACITY.toLocaleString()}, decisions = ${DECISIONS.toLocaleString()})`, () => {
  benchmark('keyed table versus a naive Map of fixed-window counters', async ({ bench }) => {
    const tableTime = scriptedClock()
    const table = keyedRateLimitTable<number>({
      maxKeyCount: 2 * CAPACITY,
      whenFull: 'allow-untracked',
      clock: tableTime.clock,
      meter: (clock) => fixedWindowRateLimiter({ capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock }),
    })
    const naiveTime = scriptedClock()
    const counters = new Map<number, { windowIndex: number; used: number }>()
    const naiveTake = (client: number, weight: number): boolean => {
      const windowIndex = Math.floor(naiveTime.clock() / WINDOW_DURATION)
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
    const runTable = risingSchedule(tableTime.set)
    const runNaive = risingSchedule(naiveTime.set)
    const decideTable = (index: number): boolean => table.take(index % CAPACITY, WEIGHTS[index]!).outcome === 'allowed'
    const decideNaive = (index: number): boolean => naiveTake(index % CAPACITY, WEIGHTS[index]!)

    for (let run = 0; run < 2; run += 1) {
      assert.equal(runTable(decideTable), runNaive(decideNaive), `the table and the baseline disagree on run ${run}`)
    }

    assert.equal(table.size, CAPACITY)
    assert.equal(counters.size, CAPACITY)

    await bench.compare(
      bench('Map of counters', () => {
        sink[0] = runNaive(decideNaive)
      }),
      bench('keyedRateLimitTable', () => {
        sink[0] = runTable(decideTable)
      }),
      BENCH_OPTIONS,
    )
  })
})
