import { describe, expect, it } from 'vitest'
import { CACHE_ERROR_CODES, CACHE_INVALID_INPUT_ERROR_CODES, CACHE_KINDS, CacheInvalidInputError } from 'src'
import { assertClockReading, assertEntryWeight, assertValue, resolveCacheOptions } from 'src/internal/validation'

const weighOne = (): number => 1
const clockAtZero = (): number => 0

function invalidInput(code: string): unknown {
  return expect.objectContaining({ packageName: '@knotkit/cache', _tag: 'InvalidInputError', code })
}

describe('CACHE_KINDS', () => {
  it('enumerates the three eviction policies, frozen', () => {
    expect(CACHE_KINDS).toEqual(['least-recently-used', 'sieve', 's3-fifo'])
    expect(Object.isFrozen(CACHE_KINDS)).toBe(true)
  })
})

describe('CacheInvalidInputError', () => {
  it('carries the package name and a code from CACHE_ERROR_CODES', () => {
    const error = new CacheInvalidInputError('INVALID_CAPACITY', 'capacity must be positive')

    expect(error.packageName).toBe('@knotkit/cache')
    expect(error._tag).toBe('InvalidInputError')
    expect(CACHE_ERROR_CODES).toContain(error.code)
  })

  it('derives CACHE_ERROR_CODES from the invalid-input list', () => {
    expect(CACHE_ERROR_CODES).toEqual(CACHE_INVALID_INPUT_ERROR_CODES)
    expect(CACHE_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'INVALID_CAPACITY',
        'INVALID_WEIGHT',
        'ENTRY_TOO_HEAVY',
        'INVALID_VALUE',
        'INVALID_TIME_TO_LIVE',
        'MISSING_CLOCK',
        'INVALID_CLOCK_READING',
      ]),
    )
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
