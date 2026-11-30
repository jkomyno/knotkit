import { describe, expect, it } from 'bun:test'
import { isInvalidInputError } from 'knotkit/errors'
import { DEQUE_ERROR_CODES, DEQUE_INVALID_INPUT_ERROR_CODES, DequeInvalidInputError } from '../../src'

describe('DequeInvalidInputError', () => {
  it('carries the package name, the invalid-input tag, and its code', () => {
    const error = new DequeInvalidInputError('EMPTY', 'nothing to pop')

    expect(error.moduleName).toBe('knotkit/deque')
    expect(error._tag).toBe('InvalidInputError')
    expect(error.code).toBe('EMPTY')
    expect(isInvalidInputError(error)).toBe(true)
  })
})

describe('DEQUE_ERROR_CODES', () => {
  it('derives from the invalid-input list and holds every code the package throws', () => {
    expect(DEQUE_ERROR_CODES).toBe(DEQUE_INVALID_INPUT_ERROR_CODES)
    expect([...DEQUE_ERROR_CODES]).toEqual([
      'EMPTY',
      'INVALID_CAPACITY',
      'INVALID_VALUE',
      'INVALID_INDEX',
      'MAX_CAPACITY_EXCEEDED',
      'MODIFIED_DURING_ITERATION',
    ])
  })
})
