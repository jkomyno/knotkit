import { describe, expect, it } from 'vitest'
import { CACHE_ERROR_CODES, CACHE_INVALID_INPUT_ERROR_CODES, CACHE_KINDS } from 'src'
import {
  assertClockReading,
  assertEntryWeight,
  assertOutsidePolicyCallback,
  assertValue,
  assertVictimSlot,
  resolveCacheOptions,
} from 'src/internal/validation'
import { factories, invalidInput } from './helpers/harness'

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
