import assert from 'node:assert/strict'
import {
  fixedWindowRateLimiter,
  keyedRateLimitTable,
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

// Two units of capacity over a trailing window of four whole milliseconds: the smallest
// scale at which a boundary, a denial's least wait, and a decayed previous window are all
// reachable inside six actions. Every action but the last is a public call with a weight a
// caller could ask for; the last advances the injected clock by exactly one millisecond.
const capacity = 2
const windowDuration = 4
const refillAmount = 1
const depth = 6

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

const codes = { allowed: 1, denied: 2, 'never-fits': 3, refused: 4 }

function codeOf(decision) {
  return codes[decision.outcome]
}

function retryOf(decision) {
  return decision.outcome === 'denied' ? decision.retryAfter : 0
}

/** A table reports an allowance with `untracked`, so compare against the meter-shaped record it wraps. */
function tracked(decision) {
  return decision.outcome === 'allowed' ? { outcome: 'allowed', untracked: false } : decision
}

/** Every meter kind, its factory, and the oracle built from that kind's promise. */
const meters = [
  {
    kind: 'fixed-window',
    factory: fixedWindowRateLimiter,
    reference: () => referenceFixedWindow(capacity, windowDuration),
  },
  {
    kind: 'sliding-window-log',
    factory: slidingWindowLogRateLimiter,
    reference: () => referenceSlidingWindowLog(capacity, windowDuration),
  },
  {
    kind: 'sliding-window-counter',
    factory: slidingWindowCounterRateLimiter,
    reference: () => referenceTwoWindowCounter(capacity, windowDuration),
  },
  {
    kind: 'token-bucket',
    factory: tokenBucketRateLimiter,
    reference: () => twoNumberBucket(capacity, windowDuration, refillAmount),
  },
]

// The model's Kind constant is the position in RATE_LIMITER_KINDS plus one, so a new kind
// or a reordered table fails here rather than quietly modeling the wrong rule.
for (const [index, { kind }] of meters.entries()) {
  assert.equal(RATE_LIMITER_KINDS[index], kind, `Model kind ${index + 1} is not ${kind}`)
}

/**
 * Replay `history` through one meter beside its oracle and report what the model reads.
 *
 * Every `take` and `peek` is compared with the oracle before it is recorded, so a decision
 * this file reports is one two independent statements of the kind agree on. The report is the
 * recorded decisions and retry waits, the three peeks a caller can still ask for, and how
 * long the meter stays unfresh.
 */
function replayMeter(factory, makeReference, kind, history) {
  let time = 0
  const meter = factory({ capacity, windowDuration, refillAmount, clock: () => time })
  const reference = makeReference()

  assert.equal(meter.kind, kind)
  assert.equal(meter.capacity, capacity)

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

/**
 * Replay `history` through the keyed table beside an unbounded table of reference meters.
 *
 * The reference holds one fixed-window reference meter per key the bounded table ever held,
 * so it never forgets; the replay separately holds the bound's one rule — a new key is taken
 * when there is room or when the held key's meter is fresh — which is the rule the model
 * states. The second table differs only in its table-full choice, so the replay also requires
 * `allow-untracked` to answer exactly `refused` with an untracked allowance and everything else
 * identically.
 */
function replayTable(history) {
  let time = 0
  const clock = () => time
  const build = (whenFull) =>
    keyedRateLimitTable({
      maxKeyCount: 1,
      whenFull,
      clock,
      meter: (reading) => fixedWindowRateLimiter({ capacity, windowDuration, clock: reading }),
    })
  const table = build('refuse')
  const permissive = build('allow-untracked')

  // An unbounded key table: one reference meter per key, and the key the bound currently holds.
  const unbounded = new Map()
  const referenceMeter = (key) => {
    let meter = unbounded.get(key)

    if (meter === undefined) {
      meter = referenceFixedWindowMeter(clock, capacity, windowDuration)
      unbounded.set(key, meter)
    }

    return meter
  }
  let held = 0

  // A weight no meter could admit is a fact about the request, answered before the key bound.
  const expectTake = (key, weight) => {
    if (weight > capacity) {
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

    return weight > capacity ? { outcome: 'never-fits' } : { outcome: 'allowed' }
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
    constants: `Capacity = ${capacity} Window = ${windowDuration} Refill = ${refillAmount} Kind = ${index + 1} Mode = 1`,
    actions: meterActions,
    depth,
    replay: (history) => replayMeter(factory, reference, kind, history),
  })),
  {
    pkg: 'rate-limit',
    factory: keyedRateLimitTable.name,
    kinds: [],
    model: 'RateLimit',
    scenario: 'table',
    constants: `Capacity = ${capacity} Window = ${windowDuration} Refill = ${refillAmount} Kind = 5 Mode = 1`,
    actions: tableActions,
    depth,
    replay: (history) => replayTable(history),
  },
]
