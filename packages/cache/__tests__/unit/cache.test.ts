import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { layoutRows } from 'knotkit/testing'
import {
  CACHE_ERROR_CODES,
  CACHE_INVALID_INPUT_ERROR_CODES,
  CACHE_KINDS,
  CUSTOM_CACHE_KINDS,
  __CUSTOM_CACHE_LAYOUTS,
  type CacheFactory,
  type CacheOptions,
} from '../../src'
import {
  assertClockReading,
  assertEntryWeight,
  assertOutsidePolicyCallback,
  assertValue,
  assertVictimSlot,
  resolveCacheOptions,
} from '../../src/internal/validation'
import { factories, invalidInput, manualClock, weighValue } from './helpers/harness'
import { leastRecentlyUsedPolicy } from './helpers/policies'

const weighOne = (): number => 1
const clockAtZero = (): number => 0

describe('CACHE_KINDS', () => {
  it('enumerates the three eviction policies', () => {
    expect(CACHE_KINDS).toEqual(['least-recently-used', 'sieve', 's3-fifo'])
  })
})

describe('CacheInvalidInputError', () => {
  it('derives CACHE_ERROR_CODES from the invalid-input list', () => {
    expect(CACHE_ERROR_CODES).toEqual(CACHE_INVALID_INPUT_ERROR_CODES)
  })
})

describe('resolveCacheOptions', () => {
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5])('rejects unweighted capacity %s', (capacity) => {
    expect(() => resolveCacheOptions({ capacity })).toThrowError(invalidInput('INVALID_CAPACITY'))
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects weighted capacity %s', (capacity) => {
    expect(() => resolveCacheOptions({ capacity, weigh: weighOne })).toThrowError(invalidInput('INVALID_CAPACITY'))
  })

  it('accepts a fractional capacity when entries are weighed', () => {
    expect(resolveCacheOptions({ capacity: 2.5, weigh: weighOne }).capacity).toBe(2.5)
  })

  it('accepts a positive integer capacity without expiry', () => {
    expect(resolveCacheOptions({ capacity: 3 })).toEqual({ capacity: 3, weigh: undefined, expiry: undefined })
  })

  it('rejects timeToLive given without a clock', () => {
    expect(() => resolveCacheOptions({ capacity: 1, timeToLive: 100 })).toThrowError(invalidInput('MISSING_CLOCK'))
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects timeToLive %s', (timeToLive) => {
    expect(() => resolveCacheOptions({ capacity: 1, timeToLive, clock: clockAtZero })).toThrowError(
      invalidInput('INVALID_TIME_TO_LIVE'),
    )
  })

  it('pairs a valid timeToLive with its clock', () => {
    expect(resolveCacheOptions({ capacity: 1, timeToLive: 100, clock: clockAtZero }).expiry).toEqual({
      timeToLive: 100,
      clock: clockAtZero,
    })
  })
})

describe('assertValue', () => {
  it('rejects undefined so that an absent read is unambiguous', () => {
    expect(() => assertValue(undefined)).toThrowError(invalidInput('INVALID_VALUE'))
  })

  it.each([null, 0, '', false])('accepts %s', (value) => {
    expect(assertValue(value)).toBe(value)
  })
})

describe('assertEntryWeight', () => {
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects weight %s', (weight) => {
    expect(() => assertEntryWeight(weight, 10)).toThrowError(invalidInput('INVALID_WEIGHT'))
  })

  it('rejects an entry heavier than capacity', () => {
    expect(() => assertEntryWeight(11, 10)).toThrowError(invalidInput('ENTRY_TOO_HEAVY'))
  })

  it('accepts an entry whose weight equals capacity', () => {
    expect(assertEntryWeight(10, 10)).toBe(10)
  })
})

describe('assertClockReading', () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('rejects reading %s', (reading) => {
    expect(() => assertClockReading(reading)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
  })

  it('accepts a negative finite reading, since only differences between readings matter', () => {
    expect(assertClockReading(-5)).toBe(-5)
  })
})

describe('assertVictimSlot', () => {
  it('rejects a key the cache does not hold', () => {
    expect(() => assertVictimSlot(0, 3)).toThrowError(invalidInput('INVALID_VICTIM'))
  })

  it('rejects the slot of the key being set', () => {
    expect(() => assertVictimSlot(3, 3)).toThrowError(invalidInput('INVALID_VICTIM'))
  })

  it('accepts any other live slot, with or without a protected one', () => {
    expect(assertVictimSlot(2, 3)).toBe(2)
    expect(assertVictimSlot(2, 0)).toBe(2)
  })
})

describe('assertOutsidePolicyCallback', () => {
  it('rejects a call made while a policy callback runs', () => {
    expect(() => assertOutsidePolicyCallback(true)).toThrowError(invalidInput('REENTRANT_POLICY'))
  })

  it('accepts a call made outside every callback', () => {
    expect(() => assertOutsidePolicyCallback(false)).not.toThrow()
  })
})

describe.each(factories)('%s iteration', (_kind, create) => {
  it('fixes its cutoff when keys(), values(), or entries() is called, not on the first step', () => {
    const cache = create<string, number>({ capacity: 4 })

    cache.set('a', 1)

    const keys = cache.keys()
    const values = cache.values()
    const entries = cache.entries()

    cache.set('b', 2)

    expect([...keys]).toEqual(['a'])
    expect([...values]).toEqual([1])
    expect([...entries]).toEqual([{ key: 'a', value: 1 }])
  })
})

describe.each(factories)('%s weighted replacement', (_kind, create) => {
  it('keeps the new weight when it is many orders of magnitude below the one it replaces', () => {
    const cache = create<string, number>({ capacity: 1e20, weigh: (_key, value) => value })

    cache.set('a', 1e20)
    cache.set('a', 1)

    expect(cache.totalWeight).toBe(1)
  })
})

const numericFactories: readonly (readonly [string, CacheFactory])[] = [
  ...factories,
  ...layoutRows(CUSTOM_CACHE_KINDS, __CUSTOM_CACHE_LAYOUTS).map(([kind, create]) => {
    const withPolicy: CacheFactory = <K, V>(options: CacheOptions<K, V>) =>
      create<K, V>({ ...options, policy: leastRecentlyUsedPolicy<K> })

    return [kind, withPolicy] as const
  }),
]

describe.each(numericFactories)('%s numeric bounds', (_kind, create) => {
  it('evicts before a small weight can be rounded out of a full capacity', () => {
    const cache = create<string, number>({ capacity: 1e16, weigh: weighValue })

    cache.set('large', 1e16)

    expect(cache.set('small', 1)).toEqual([{ key: 'large', value: 1e16 }])
    expect(cache.totalWeight).toBe(1)
    expect(cache.size).toBe(1)
  })

  it('preserves small weights when a much larger entry is deleted or replaced', () => {
    const cache = create<string, number>({ capacity: 1e20, weigh: weighValue })

    cache.set('large', 1e16)
    cache.set('small', 0.125)
    cache.set('large', 0.25)
    expect(cache.totalWeight).toBe(0.375)

    cache.set('large', 1e16)
    cache.delete('large')
    expect(cache.totalWeight).toBe(0.125)
    cache.clear()
    expect(cache.totalWeight).toBe(0)
    cache.set('new', 0.5)
    expect(cache.totalWeight).toBe(0.5)
  })

  it('preserves subnormal weights and compares proposed sums without overflowing', () => {
    const cache = create<string, number>({ capacity: Number.MAX_VALUE, weigh: weighValue })

    cache.set('small', Number.MIN_VALUE)
    cache.set('large', Number.MAX_VALUE / 2)
    cache.delete('large')
    expect(cache.totalWeight).toBe(Number.MIN_VALUE)

    expect(cache.set('large', Number.MAX_VALUE)).toEqual([{ key: 'small', value: Number.MIN_VALUE }])
    expect(cache.totalWeight).toBe(Number.MAX_VALUE)
    expect(cache.set('other', Number.MAX_VALUE)).toEqual([{ key: 'large', value: Number.MAX_VALUE }])
    expect(cache.totalWeight).toBe(Number.MAX_VALUE)
  })

  it('enforces the exact binary sum rather than applying a tolerance at capacity', () => {
    const cache = create<string, number>({ capacity: 0.3, weigh: weighValue })

    cache.set('a', 0.1)
    expect(cache.set('b', 0.2)).toEqual([{ key: 'a', value: 0.1 }])
    expect(cache.totalWeight).toBe(0.2)
  })

  it('rounds the reported sum once with ties to even while preserving each contribution', () => {
    const cache = create<string, number>({ capacity: 1e20, weigh: weighValue })

    cache.set('large', 1e16)
    cache.set('a', 1)
    expect(cache.totalWeight).toBe(1e16)
    cache.set('b', 1)
    expect(cache.totalWeight).toBe(1e16 + 2)
    cache.set('c', 1)
    expect(cache.totalWeight).toBe(1e16 + 4)
    cache.delete('large')
    expect(cache.totalWeight).toBe(3)
  })

  it('retains the remaining weight after generated mixed-magnitude removals', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: Number.MIN_VALUE, max: 2 ** 900, noNaN: true }), { minLength: 2, maxLength: 16 }),
        (weights) => {
          const cache = create<number, number>({ capacity: Number.MAX_VALUE, weigh: weighValue })

          for (const [key, weight] of weights.entries()) {
            cache.set(key, weight)
          }

          for (let key = 0; key < weights.length - 1; key += 1) {
            cache.delete(key)
          }

          expect(cache.size).toBe(1)
          expect(cache.totalWeight).toBe<unknown>(weights.at(-1))
        },
      ),
    )
  })

  it('measures age without rounding a positive TTL into an immediate expiry', () => {
    const { clock, setTime } = manualClock(1e16)
    const cache = create<string, number>({ capacity: 1, timeToLive: 1, clock })

    cache.set('a', 1)

    expect(cache.get('a')).toBe(1)
    expect(cache.peek('a')).toBe(1)
    expect(cache.has('a')).toBe(true)
    expect([...cache.entries()]).toEqual([{ key: 'a', value: 1 }])

    setTime(1e16 + 2)
    expect([...cache.entries()]).toEqual([])
    expect(cache.deleteExpired()).toBe(1)
    expect(cache.totalWeight).toBe(0)
  })

  it('refreshes the insertion reading on replacement and silently drops expired victims', () => {
    const { clock, setTime } = manualClock(1e16)
    const cache = create<string, number>({ capacity: 1, timeToLive: 3, clock })

    cache.set('a', 1)
    setTime(1e16 + 2)
    cache.set('a', 2)
    setTime(1e16 + 4)
    expect(cache.peek('a')).toBe(2)
    setTime(1e16 + 6)
    expect(cache.set('b', 3)).toEqual([])
    expect(cache.get('b')).toBe(3)
  })
})
