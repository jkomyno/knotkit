import { describe, expect, it } from 'bun:test'
import { isInvalidInputError } from 'knotkit/errors'
import { ORDERED_MAP_ERROR_CODES, ORDERED_MAP_INVALID_INPUT_ERROR_CODES, OrderedMapInvalidInputError } from '../../src'

describe('OrderedMapInvalidInputError', () => {
  it('carries the package name, the invalid-input tag, and its code', () => {
    const error = new OrderedMapInvalidInputError('INVALID_INDEX', 'invalid position')

    expect(error.moduleName).toBe('knotkit/ordered-map')
    expect(error._tag).toBe('InvalidInputError')
    expect(error.code).toBe('INVALID_INDEX')
    expect(isInvalidInputError(error)).toBe(true)
  })
})

describe('ORDERED_MAP_ERROR_CODES', () => {
  it('derives from the invalid-input list and holds every code the package throws', () => {
    expect(ORDERED_MAP_ERROR_CODES).toBe(ORDERED_MAP_INVALID_INPUT_ERROR_CODES)
    expect([...ORDERED_MAP_ERROR_CODES]).toEqual(['INVALID_INDEX', 'INVALID_SOURCE_VALUE', 'MODIFIED_DURING_ITERATION'])
  })
})
