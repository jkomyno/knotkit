import assert from 'node:assert/strict'
import fc from 'fast-check'
import { describe, it } from 'vitest'
import { type Cache, type CacheEntry, type CacheOptions, customCache } from 'src'
import { type ManualClock, manualClock } from './helpers/harness'
import { type ReferenceLeastRecentlyUsedCache, referenceLeastRecentlyUsedCache } from './helpers/models'
import { type InspectablePolicy, leastRecentlyUsedPolicy } from './helpers/policies'

/** One of the four option shapes the adapter is swept under. */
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

const KEY_COUNT = 12
const UNWEIGHTED_CAPACITY = 5
const WEIGHTED_CAPACITY = 15
const TIME_TO_LIVE = 100

const weighValue = (_key: number, value: number): number => value

function optionsFor(configuration: Configuration, clock: ManualClock): CacheOptions<number, number> {
  return {
    capacity: configuration.weighted ? WEIGHTED_CAPACITY : UNWEIGHTED_CAPACITY,
    ...(configuration.weighted ? { weigh: weighValue } : {}),
    ...(configuration.expiring ? { timeToLive: TIME_TO_LIVE, clock: clock.clock } : {}),
  }
}

const byKey = (left: CacheEntry<number, number>, right: CacheEntry<number, number>): number => left.key - right.key

interface Model {
  readonly reference: ReferenceLeastRecentlyUsedCache<number, number>
  readonly clock: ManualClock
  /** The policy instance the cache under test built, so its bookkeeping can be checked against the cache. */
  readonly policy: () => InspectablePolicy<number>
}

type Command = fc.Command<Model, Cache<number, number>>

/** The invariants every command leaves in place, checked after each one. */
function verify(model: Model, real: Cache<number, number>): void {
  const { reference, policy } = model

  assert.equal(real.size, reference.size, 'size')
  assert.equal(real.totalWeight, reference.totalWeight, 'totalWeight')
  assert.deepEqual([...real.entries()].toSorted(byKey), reference.entries().toSorted(byKey))
  // added and deleted balance exactly: the policy tracks every key the cache
  // holds, expired entries nothing has touched included, and nothing else.
  assert.equal(
    policy().tracked().length,
    real.size,
    'the policy tracks a different number of keys than the cache holds',
  )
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

const key = fc.integer({ min: 0, max: KEY_COUNT - 1 })

const anyCommand: fc.Arbitrary<Command> = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.tuple(key, fc.integer({ min: 1, max: 6 })).map(([setKey, value]) =>
      command(`set(${setKey}, ${value})`, ({ reference }, real) => {
        assert.deepEqual(real.set(setKey, value), reference.set(setKey, value))
      }),
    ),
  },
  {
    weight: 5,
    arbitrary: key.map((getKey) =>
      command(`get(${getKey})`, ({ reference }, real) => assert.equal(real.get(getKey), reference.get(getKey))),
    ),
  },
  {
    weight: 1,
    arbitrary: key.map((peekKey) =>
      command(`peek(${peekKey})`, ({ reference }, real) => assert.equal(real.peek(peekKey), reference.peek(peekKey))),
    ),
  },
  {
    weight: 1,
    arbitrary: key.map((hasKey) =>
      command(`has(${hasKey})`, ({ reference }, real) => assert.equal(real.has(hasKey), reference.has(hasKey))),
    ),
  },
  {
    weight: 1,
    arbitrary: key.map((deleteKey) =>
      command(`delete(${deleteKey})`, ({ reference }, real) =>
        assert.equal(real.delete(deleteKey), reference.delete(deleteKey)),
      ),
    ),
  },
  {
    weight: 3,
    arbitrary: fc
      .integer({ min: -20, max: 60 })
      .map((by) => command(`advance(${by})`, ({ clock }) => clock.setTime(clock.clock() + by))),
  },
  {
    weight: 1,
    arbitrary: fc.constant(
      command('deleteExpired()', ({ reference }, real) =>
        assert.equal(real.deleteExpired(), reference.deleteExpired()),
      ),
    ),
  },
  {
    weight: 1,
    arbitrary: fc.constant(
      command('clear()', ({ reference }, real) => {
        real.clear()
        reference.clear()
      }),
    ),
  },
)

const commands = fc.commands<Model, Cache<number, number>>([anyCommand], { maxCommands: 100, size: 'max' })

describe.each(CONFIGURATIONS)('customCache with a least-recently-used policy ($label)', (configuration) => {
  it('agrees with the least-recently-used reference model over generated command sequences', () => {
    fc.assert(
      fc.property(commands, (sequence) => {
        fc.modelRun(() => {
          const clock = manualClock(0)
          const options = optionsFor(configuration, clock)
          let built: InspectablePolicy<number> | undefined
          const real = customCache<number, number>({
            ...options,
            policy: (capacity) => {
              built = leastRecentlyUsedPolicy<number>(capacity)
              return built
            },
          })
          const policy = (): InspectablePolicy<number> => {
            assert.ok(built !== undefined, 'customCache did not call its policy factory')
            return built
          }
          return { model: { reference: referenceLeastRecentlyUsedCache(options), clock, policy }, real }
        }, sequence)
      }),
    )
  })
})
