import { describe, expect, it } from 'bun:test'
import { isInvalidInputError } from 'knotkit/errors'
import {
  FREQUENCY_TABLE_ERROR_CODES,
  FREQUENCY_TABLE_INVALID_INPUT_ERROR_CODES,
  FrequencyTableInvalidInputError,
} from '../../src'

describe('FrequencyTableInvalidInputError', () => {
  it('carries the package name, the invalid-input tag, and its code', () => {
    const error = new FrequencyTableInvalidInputError('COUNT_UNDERFLOW', 'removal exceeds the count')

    expect(error.moduleName).toBe('knotkit/frequency-table')
    expect(error._tag).toBe('InvalidInputError')
    expect(error.code).toBe('COUNT_UNDERFLOW')
    expect(isInvalidInputError(error)).toBe(true)
  })
})

describe('FREQUENCY_TABLE_ERROR_CODES', () => {
  it('derives from the invalid-input list and holds every code the package throws', () => {
    expect(FREQUENCY_TABLE_ERROR_CODES).toBe(FREQUENCY_TABLE_INVALID_INPUT_ERROR_CODES)
    expect([...FREQUENCY_TABLE_ERROR_CODES]).toEqual([
      'INVALID_CAPACITY',
      'INVALID_INDEX',
      'INVALID_RANGE',
      'INVALID_DELTA',
      'COUNT_UNDERFLOW',
      'COUNT_OVERFLOW',
    ])
  })
})
