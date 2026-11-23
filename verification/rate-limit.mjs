import assert from 'node:assert/strict'
import {
  fixedWindowRateLimiter,
  keyedRateLimitTable,
  RATE_LIMIT_OUTCOMES,
  RATE_LIMITER_KINDS,
  slidingWindowCounterRateLimiter,
  slidingWindowLogRateLimiter,
  tokenBucketRateLimiter,
} from 'knotkit/rate-limit'
import { twoNumberBucket } from '../packages/rate-limit/__tests__/unit/helpers/two-number-bucket.ts'
import {
  referenceFixedWindow,
  referenceFixedWindowMeter,
  referenceSlidingWindowLog,
  referenceTwoWindowCounter,
} from '../packages/rate-limit/__tests__/unit/helpers/window-references.ts'

const CAPACITY = 2
const WINDOW_DURATION = 4
const REFILL_AMOUNT = 1
const DEPTH = 6

const meterSteps = [
  { name: 'take(1)', weight: 1 },
  { name: 'take(2)', weight: 2 },
  { name: 'take(3)', weight: 3 },
  { name: 'peek(2)', weight: 2, peek: true },
  { name: 'tick' },
]

const tableSteps = [
  { key: 1, weight: 1, name: 'take(a, 1)' },
  { key: 2, weight: 1, name: 'take(b, 1)' },
  { key: 1, weight: 3, name: 'take(a, 3)' },
  { key: 1, weight: 1, name: 'peek(a, 1)', peek: true },
  { name: 'tick' },
]

const meterActions = meterSteps.map((step) => step.name)
const tableActions = tableSteps.map((step) => step.name)
const keys = [1, 2]
const weights = [1, 2, 3]

function codeOf(decision) {
  return RATE_LIMIT_OUTCOMES.indexOf(decision.outcome) + 1
}

function retryOf(decision) {
  return decision.outcome === 'denied' ? decision.retryAfter : 0
}

function tracked(decision) {
  return decision.outcome === 'allowed' ? { outcome: 'allowed', untracked: false } : decision
}

const meters = [
  {
    kind: 'fixed-window',
    factory: fixedWindowRateLimiter,
    reference: () => referenceFixedWindow(CAPACITY, WINDOW_DURATION),
  },
  {
    kind: 'sliding-window-log',
    factory: slidingWindowLogRateLimiter,
    reference: () => referenceSlidingWindowLog(CAPACITY, WINDOW_DURATION),
  },
  {
    kind: 'sliding-window-counter',
    factory: slidingWindowCounterRateLimiter,
    reference: () => referenceTwoWindowCounter(CAPACITY, WINDOW_DURATION),
  },
  {
    kind: 'token-bucket',
    factory: tokenBucketRateLimiter,
    reference: () => twoNumberBucket(CAPACITY, WINDOW_DURATION, REFILL_AMOUNT),
  },
]

for (const [index, { kind }] of meters.entries()) {
  assert.equal(RATE_LIMITER_KINDS[index], kind, `Model kind ${index + 1} is not ${kind}`)
}

function replayMeter(factory, makeReference, kind, history) {
  let time = 0
  const meter = factory({
    capacity: CAPACITY,
    windowDuration: WINDOW_DURATION,
    refillAmount: REFILL_AMOUNT,
    clock: () => time,
  })
  const reference = makeReference()

  assert.equal(meter.kind, kind)
  assert.equal(meter.capacity, CAPACITY)

  const outcomes = []
  const retries = []

  const record = (actual, expected) => {
    assert.deepEqual(actual, expected)
    outcomes.push(codeOf(actual))
    retries.push(retryOf(actual))
  }

  for (const op of history) {
    const step = meterSteps[op - 1]

    if (step.weight === undefined) {
      time += 1
    } else if (step.peek) {
      record(meter.peek(step.weight), reference.peek(time, step.weight))
    } else {
      record(meter.take(step.weight), reference.take(time, step.weight))
    }
  }

  const finalCodes = []
  const finalRetries = []

  for (const weight of weights) {
    const decision = meter.peek(weight)

    assert.deepEqual(decision, reference.peek(time, weight))
    finalCodes.push(codeOf(decision))
    finalRetries.push(retryOf(decision))
  }

  return [outcomes, retries, finalCodes, finalRetries, Math.max(0, meter.freshAt() - time)]
}

function replayTable(history) {
  let time = 0
  const clock = () => time
  const build = (whenFull) =>
    keyedRateLimitTable({
      maxKeyCount: 1,
      whenFull,
      clock,
      meter: (reading) =>
        fixedWindowRateLimiter({ capacity: CAPACITY, windowDuration: WINDOW_DURATION, clock: reading }),
    })
  const table = build('refuse')
  const permissive = build('allow-untracked')

  const unbounded = new Map()
  const referenceMeter = (key) => {
    let meter = unbounded.get(key)

    if (meter === undefined) {
      meter = referenceFixedWindowMeter(clock, CAPACITY, WINDOW_DURATION)
      unbounded.set(key, meter)
    }

    return meter
  }
  let held = 0

  const expectTake = (key, weight) => {
    if (weight > CAPACITY) {
      return { outcome: 'never-fits' }
    }

    if (key === held || held === 0 || referenceMeter(held).freshAt() <= time) {
      held = key

      return referenceMeter(key).take(weight)
    }

    return { outcome: 'refused' }
  }

  const expectPeek = (key, weight) => {
    if (key === held) {
      return referenceMeter(key).peek(weight)
    }

    return weight > CAPACITY ? { outcome: 'never-fits' } : { outcome: 'allowed' }
  }

  const outcomes = []
  const retries = []

  for (const op of history) {
    const step = tableSteps[op - 1]

    if (step.key === undefined) {
      time += 1
      continue
    }

    const expected = step.peek ? expectPeek(step.key, step.weight) : expectTake(step.key, step.weight)
    const decision = step.peek ? table.peek(step.key, step.weight) : table.take(step.key, step.weight)
    const other = step.peek ? permissive.peek(step.key, step.weight) : permissive.take(step.key, step.weight)

    assert.deepEqual(decision, expected.outcome === 'refused' ? expected : tracked(expected))

    if (expected.outcome === 'refused') {
      assert.deepEqual(other, { outcome: 'allowed', untracked: true })
    } else {
      assert.deepEqual(other, decision)
    }

    assert.equal(table.size, held === 0 ? 0 : 1)
    assert.equal(permissive.size, table.size)
    outcomes.push(codeOf(decision))
    retries.push(retryOf(decision))
  }

  const finalCodes = []
  const finalRetries = []

  for (const key of keys) {
    const rowCodes = []
    const rowRetries = []

    for (const weight of weights) {
      const decision = table.peek(key, weight)
      const expected = expectPeek(key, weight)

      assert.deepEqual(decision, tracked(expected))
      rowCodes.push(codeOf(decision))
      rowRetries.push(retryOf(decision))
    }

    finalCodes.push(rowCodes)
    finalRetries.push(rowRetries)
  }

  return [table.size, outcomes, retries, finalCodes, finalRetries]
}

export const rateLimit = [
  ...meters.map(({ kind, factory, reference }, index) => ({
    pkg: 'rate-limit',
    factory: factory.name,
    kinds: [kind],
    model: 'RateLimit',
    scenario: 'meter',
    constants: `Capacity = ${CAPACITY} Window = ${WINDOW_DURATION} Refill = ${REFILL_AMOUNT} Kind = ${index + 1} Mode = 1`,
    actions: meterActions,
    depth: DEPTH,
    replay: (history) => replayMeter(factory, reference, kind, history),
  })),
  {
    pkg: 'rate-limit',
    factory: keyedRateLimitTable.name,
    kinds: [],
    model: 'RateLimit',
    scenario: 'table',
    constants: `Capacity = ${CAPACITY} Window = ${WINDOW_DURATION} Refill = ${REFILL_AMOUNT} Kind = 5 Mode = 1`,
    actions: tableActions,
    depth: DEPTH,
    replay: (history) => replayTable(history),
  },
]
