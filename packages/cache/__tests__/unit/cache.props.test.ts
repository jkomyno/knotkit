import assert from 'node:assert/strict'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CACHE_LAYOUTS, type Cache, type CacheEntry, type CacheKind, type CacheOptions } from 'src'
import { factories, type ManualClock, manualClock } from './helpers/harness'
import { type ReferenceLeastRecentlyUsedCache, referenceLeastRecentlyUsedCache } from './helpers/models'
import { type ReferenceS3FifoCache, referenceS3FifoCache } from './helpers/s3-fifo-model'
import { type ReferenceSieveCache, referenceSieveCache } from './helpers/sieve-model'

type ReferenceCache =
  | ReferenceLeastRecentlyUsedCache<number, number>
  | ReferenceSieveCache<number, number>
  | ReferenceS3FifoCache<number, number>

/** Each policy's naive oracle, keyed like `CACHE_LAYOUTS` so a new kind fails to typecheck until it has one. */
const REFERENCE_MODELS: Readonly<Record<CacheKind, (options: CacheOptions<number, number>) => ReferenceCache>> = {
  'least-recently-used': referenceLeastRecentlyUsedCache,
  sieve: referenceSieveCache,
  's3-fifo': referenceS3FifoCache,
}

/** One of the four option shapes every kind is swept under. */
interface Configuration {
  readonly label: string
  readonly weighted: boolean
  readonly expiring: boolean
}

const CONFIGURATIONS: readonly Configuration[] = [
  { label: 'unweighted, no expiry', weighted: false, expiring: false },
  { label: 'weighted, no expiry', weighted: true, expiring: false },
  { label: 'unweighted, expiry', weighted: false, expiring: true },
  { label: 'weighted, expiry', weighted: true, expiring: true },
]

/** Keys `0` to `KEY_COUNT - 1`; more keys than an unweighted cache holds, so eviction is common. */
const KEY_COUNT = 12
const ALL_KEYS: readonly number[] = Array.from({ length: KEY_COUNT }, (_, key) => key)
const UNWEIGHTED_CAPACITY = 5
const WEIGHTED_CAPACITY = 15
const TIME_TO_LIVE = 100

/** Weights a weighted cache by the value stored, so a generated value is also a generated weight. */
const weighValue = (_key: number, value: number): number => value

function optionsFor(configuration: Configuration, capacity: number, clock: ManualClock): CacheOptions<number, number> {
  return {
    capacity,
    ...(configuration.weighted ? { weigh: weighValue } : {}),
    ...(configuration.expiring ? { timeToLive: TIME_TO_LIVE, clock: clock.clock } : {}),
  }
}

const byKey = (left: CacheEntry<number, number>, right: CacheEntry<number, number>): number => left.key - right.key

const residentEntries = (cache: Cache<number, number>): CacheEntry<number, number>[] =>
  [...cache.entries()].toSorted(byKey)

interface Model {
  readonly reference: ReferenceCache
  readonly clock: ManualClock
  readonly configuration: Configuration
  readonly capacity: number
}

type Command = fc.Command<Model, Cache<number, number>>

/*
 * Commands run outside a test block, so they check with `node:assert`, which
 * throws; `fc.modelRun` reports the throw with the command sequence behind it.
 */

/** The invariants every command leaves in place, checked after each one. */
function verify(model: Model, real: Cache<number, number>): void {
  const { reference, configuration, capacity } = model
  const walked = [...real.keys()]

  assert.equal(real.size, reference.size, 'size')
  assert.equal(real.totalWeight, reference.totalWeight, 'totalWeight')
  assert.ok(real.totalWeight <= capacity, `totalWeight ${real.totalWeight} exceeds capacity ${capacity}`)
  assert.equal(new Set(walked).size, walked.length, 'a walk yielded a key twice')
  // Expired entries nothing has touched still count toward size.
  assert.ok(
    configuration.expiring ? real.size >= walked.length : real.size === walked.length,
    `size ${real.size} against ${walked.length} walked`,
  )
  assert.deepEqual(residentEntries(real), reference.entries().toSorted(byKey))
}

function command(label: string, run: (model: Model, real: Cache<number, number>) => void): Command {
  return {
    check: () => true,
    run: (model, real) => {
      run(model, real)
      verify(model, real)
    },
    toString: () => label,
  }
}

const setCommand = (key: number, value: number): Command =>
  command(`set(${key}, ${value})`, ({ reference }, real) => {
    // The evicted entries, in order, are the oracle's capacity evictions for this call.
    const evicted = real.set(key, value)

    assert.deepEqual(evicted, reference.set(key, value))
    assert.ok(!evicted.some((entry) => entry.key === key), 'set reported its own key as evicted')
    assert.equal(real.peek(key), value)
    reference.peek(key)
  })

const getCommand = (key: number): Command =>
  command(`get(${key})`, ({ reference }, real) => {
    const held = real.has(key)
    reference.has(key)
    const value = real.get(key)

    assert.equal(value, reference.get(key))
    assert.equal(value !== undefined, held, 'has disagrees with get')
  })

const peekCommand = (key: number): Command =>
  command(`peek(${key})`, ({ reference }, real) => assert.equal(real.peek(key), reference.peek(key)))

const deleteCommand = (key: number): Command =>
  command(`delete(${key})`, ({ reference }, real) => assert.equal(real.delete(key), reference.delete(key)))

const advanceCommand = (by: number): Command => ({
  ...command(`advance(${by})`, ({ clock }) => clock.setTime(clock.clock() + by)),
  check: (model) => model.configuration.expiring,
})

const deleteExpiredCommand = command('deleteExpired()', ({ reference }, real) => {
  assert.equal(real.deleteExpired(), reference.deleteExpired())
  assert.equal(real.size, [...real.keys()].length, 'size counts an expired entry after deleteExpired')
})

const clearCommand = command('clear()', ({ reference }, real) => {
  real.clear()
  reference.clear()

  assert.equal(real.size, 0)
})

const hasEveryKeyCommand = command('has(every key)', ({ reference }, real) => {
  const walked = new Set(real.keys())

  for (const key of ALL_KEYS) {
    const held = real.has(key)

    assert.equal(held, reference.has(key), `has(${key})`)
    assert.equal(held, walked.has(key), `has(${key}) disagrees with keys()`)
  }
})

const deleteEveryKeyCommand = command('delete(every key)', ({ reference }, real) => {
  for (const key of ALL_KEYS) {
    assert.equal(real.delete(key), reference.delete(key), `delete(${key})`)
  }

  assert.equal(real.size, 0)
  assert.equal(real.totalWeight, 0)
  assert.deepEqual([...real.entries()], [])
})

/**
 * Walk the keys and, at each one, delete it and set another key, so the walk
 * meets slots freed and reused after it started.
 */
const rewriteDuringWalkCommand = (offset: number): Command =>
  command(`rewrite during walk(+${offset})`, ({ reference }, real) => {
    const before = new Set(real.keys())
    const yielded: number[] = []

    for (const key of real.keys()) {
      yielded.push(key)
      assert.equal(real.delete(key), reference.delete(key))
      const replacement = (key + offset) % KEY_COUNT
      assert.deepEqual(real.set(replacement, 1), reference.set(replacement, 1))
    }

    assert.equal(new Set(yielded).size, yielded.length, 'a walk yielded a key twice')
    assert.ok(
      yielded.every((key) => before.has(key)),
      'a walk yielded a key written after it started',
    )
  })

const key = fc.integer({ min: 0, max: KEY_COUNT - 1 })
const set = fc.tuple(key, fc.integer({ min: 1, max: 6 })).map(([setKey, value]) => setCommand(setKey, value))

// Writes and reads dominate so that sequences build up full caches; the
// commands that empty the cache are rare enough not to reset every run.
const anyCommand: fc.Arbitrary<Command> = fc.oneof(
  { weight: 8, arbitrary: set },
  { weight: 5, arbitrary: key.map(getCommand) },
  { weight: 1, arbitrary: key.map(peekCommand) },
  { weight: 1, arbitrary: key.map(deleteCommand) },
  { weight: 3, arbitrary: fc.integer({ min: -20, max: 60 }).map(advanceCommand) },
  { weight: 1, arbitrary: fc.constant(deleteExpiredCommand) },
  { weight: 1, arbitrary: fc.constant(hasEveryKeyCommand) },
  { weight: 1, arbitrary: fc.integer({ min: 1, max: KEY_COUNT - 1 }).map(rewriteDuringWalkCommand) },
  { weight: 1, arbitrary: fc.constantFrom(clearCommand, deleteEveryKeyCommand) },
)

const commands = fc.commands<Model, Cache<number, number>>([anyCommand], { maxCommands: 100, size: 'max' })

const rows = factories.flatMap(([kind, create]) =>
  CONFIGURATIONS.map((configuration) => [kind, configuration.label, create, configuration] as const),
)

describe.each(rows)('%s (%s)', (kind, _label, create, configuration) => {
  it('agrees with its reference model and keeps every invariant over generated command sequences', () => {
    fc.assert(
      fc.property(commands, (sequence) => {
        fc.modelRun(() => {
          const clock = manualClock(0)
          const capacity = configuration.weighted ? WEIGHTED_CAPACITY : UNWEIGHTED_CAPACITY
          const options = optionsFor(configuration, capacity, clock)
          const model: Model = { reference: REFERENCE_MODELS[kind](options), clock, configuration, capacity }
          return { model, real: create<number, number>(options) }
        }, sequence)
      }),
    )
  })
})

describe.each(CONFIGURATIONS)('every kind ($label)', (configuration) => {
  it('holds the same entries under every kind when every key fits at once', () => {
    // Four keys of weight at most 3 never exceed either capacity, so no
    // policy ever chooses a victim and only the shared contract shows.
    const fittingKey = fc.integer({ min: 0, max: 3 })
    const step = fc.oneof(
      fc.record({ op: fc.constant('set' as const), key: fittingKey, value: fc.integer({ min: 1, max: 3 }) }),
      fc.record({ op: fc.constantFrom('get' as const, 'peek' as const, 'delete' as const), key: fittingKey }),
      fc.record({ op: fc.constant('advance' as const), by: fc.integer({ min: -20, max: 60 }) }),
    )

    fc.assert(
      fc.property(fc.array(step, { maxLength: 60, size: 'max' }), (steps) => {
        const clock = manualClock(0)
        const caches = Object.values(CACHE_LAYOUTS).map((create) =>
          create<number, number>(optionsFor(configuration, configuration.weighted ? 12 : 4, clock)),
        )

        for (const current of steps) {
          const evicted: CacheEntry<number, number>[] = []

          if (current.op === 'advance') {
            clock.setTime(clock.clock() + current.by)
          } else if (current.op === 'set') {
            for (const cache of caches) {
              evicted.push(...cache.set(current.key, current.value))
            }
          } else {
            for (const cache of caches) {
              cache[current.op](current.key)
            }
          }

          const [first, ...others] = caches.map(residentEntries)

          expect(evicted).toEqual([])
          expect(others).toEqual(others.map(() => first))
        }
      }),
    )
  })
})
