import { describe, expect, it } from 'vitest'
import {
  assertCapacity,
  assertClockReading,
  assertExactProducts,
  assertMaxKeyCount,
  assertRefillAmount,
  assertWeight,
  assertWhenFull,
  assertWindowDuration,
} from '../../src/internal/validation'
import { captureError, invalidInput } from './helpers/harness'

const ONE_DAY = 86_400_000
const ONE_MINUTE = 60_000

describe('assertWeight', () => {
  it('accepts a positive safe integer', () => {
    expect(assertWeight(1)).toBe(1)
    expect(assertWeight(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('rejects every value that is not a positive safe integer, naming the argument and the value', () => {
    for (const weight of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      const error = captureError(() => assertWeight(weight))

      expect(error).toEqual(invalidInput('INVALID_WEIGHT'))
      expect(String((error as Error).message)).toContain('weight')
      expect(String((error as Error).message)).toContain(String(weight))
    }
  })
})

describe('assertCapacity', () => {
  it('rejects a capacity that is not a positive safe integer', () => {
    expect(() => assertCapacity(0)).toThrowError(invalidInput('INVALID_CAPACITY'))
    expect(() => assertCapacity(2.5)).toThrowError(invalidInput('INVALID_CAPACITY'))
  })
})

describe('assertWindowDuration', () => {
  it('rejects a window duration that is not a positive safe integer', () => {
    expect(() => assertWindowDuration(-1)).toThrowError(invalidInput('INVALID_WINDOW_DURATION'))
  })
})

describe('assertRefillAmount', () => {
  it('rejects a refill amount that is not a positive safe integer', () => {
    expect(() => assertRefillAmount(0)).toThrowError(invalidInput('INVALID_REFILL_AMOUNT'))
  })
})

describe('assertMaxKeyCount', () => {
  it('rejects a key bound that is not a positive safe integer', () => {
    expect(() => assertMaxKeyCount(1.5)).toThrowError(invalidInput('INVALID_MAX_KEY_COUNT'))
  })
})

describe('assertWhenFull', () => {
  it('accepts each settled table-full choice', () => {
    expect(assertWhenFull('refuse')).toBe('refuse')
    expect(assertWhenFull('allow-untracked')).toBe('allow-untracked')
  })

  it('rejects anything else, naming the choices it accepts', () => {
    const error = captureError(() => assertWhenFull('admit' as 'refuse'))

    expect(error).toEqual(invalidInput('INVALID_WHEN_FULL'))
    expect(String((error as Error).message)).toContain('allow-untracked')
  })
})

describe('assertClockReading', () => {
  it('rounds a fractional reading down to whole milliseconds', () => {
    expect(assertClockReading(1500.9)).toBe(1500)
  })

  it('rejects a reading that is not finite', () => {
    expect(() => assertClockReading(Number.POSITIVE_INFINITY)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
    expect(() => assertClockReading(Number.NaN)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
  })
})

describe('assertExactProducts', () => {
  it('rejects a capacity and window whose largest product stops being exact', () => {
    expect(() => assertExactProducts(1_000_000_000, ONE_DAY)).toThrowError(invalidInput('PARAMETERS_TOO_LARGE'))
  })

  it('accepts a capacity and window whose largest product stays exact', () => {
    expect(() => assertExactProducts(1_000_000, ONE_MINUTE)).not.toThrow()
  })
})
