import { isInvalidInputError } from 'knotkit/errors'
import { describe, expect, it } from 'bun:test'
import { RATE_LIMIT_ERROR_CODES, RATE_LIMIT_INVALID_INPUT_ERROR_CODES, RateLimitInvalidInputError } from '../../src'

describe('RateLimitInvalidInputError', () => {
  it('carries the package name, the invalid-input tag, and its code', () => {
    const error = new RateLimitInvalidInputError('INVALID_WEIGHT', 'weight must be a positive safe integer, got 0')

    expect(error.moduleName).toBe('knotkit/rate-limit')
    expect(error._tag).toBe('InvalidInputError')
    expect(error.code).toBe('INVALID_WEIGHT')
    expect(isInvalidInputError(error)).toBe(true)
  })
})

describe('RATE_LIMIT_ERROR_CODES', () => {
  it('derives from the invalid-input list and holds every code the package throws', () => {
    expect(RATE_LIMIT_ERROR_CODES).toBe(RATE_LIMIT_INVALID_INPUT_ERROR_CODES)
    expect([...RATE_LIMIT_ERROR_CODES]).toEqual([
      'INVALID_CAPACITY',
      'INVALID_WINDOW_DURATION',
      'INVALID_REFILL_AMOUNT',
      'INVALID_WEIGHT',
      'INVALID_MAX_KEY_COUNT',
      'INVALID_WHEN_FULL',
      'INVALID_CLOCK_READING',
      'PARAMETERS_TOO_LARGE',
    ])
  })
})
