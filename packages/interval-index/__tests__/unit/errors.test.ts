import { describe, expect, it } from 'bun:test'
import { isInvalidInputError } from 'knotkit/errors'
import {
  INTERVAL_INDEX_ERROR_CODES,
  INTERVAL_INDEX_INVALID_INPUT_ERROR_CODES,
  IntervalIndexInvalidInputError,
} from '../../src'

describe('IntervalIndexInvalidInputError', () => {
  it('carries the package name, the invalid-input tag, and its code', () => {
    const error = new IntervalIndexInvalidInputError('INVALID_INTERVAL', 'inverted interval')

    expect(error.moduleName).toBe('knotkit/interval-index')
    expect(error._tag).toBe('InvalidInputError')
    expect(error.code).toBe('INVALID_INTERVAL')
    expect(isInvalidInputError(error)).toBe(true)
  })
})

describe('INTERVAL_INDEX_ERROR_CODES', () => {
  it('derives from the invalid-input list and holds every code the package throws', () => {
    expect([...INTERVAL_INDEX_ERROR_CODES]).toEqual([...INTERVAL_INDEX_INVALID_INPUT_ERROR_CODES])
    expect([...INTERVAL_INDEX_ERROR_CODES]).toEqual(['INVALID_INTERVAL', 'MODIFIED_DURING_ITERATION'])
  })
})
