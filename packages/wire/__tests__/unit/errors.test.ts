import { describe, expect, it } from 'vitest'

import { WIRE_ERROR_CODES, WIRE_FAILURE_REASONS, WIRE_INVALID_INPUT_ERROR_CODES, WireInvalidInputError } from 'src'

describe('WireInvalidInputError', () => {
  it('carries a closed package-scoped code', () => {
    const error = new WireInvalidInputError('INVALID_ARGUMENT', 'Invalid argument')

    expect(error).toMatchObject({
      _tag: 'InvalidInputError',
      code: 'INVALID_ARGUMENT',
      packageName: '@knotkit/wire',
    })
    expect(WIRE_INVALID_INPUT_ERROR_CODES).toEqual([
      'INVALID_ARGUMENT',
      'INVALID_STRING',
      'INVALID_CODEC_RESULT',
      'NON_INJECTIVE_CODEC',
    ])
    expect(WIRE_ERROR_CODES).toEqual(WIRE_INVALID_INPUT_ERROR_CODES)
    expect(Object.isFrozen(WIRE_INVALID_INPUT_ERROR_CODES)).toBe(true)
    expect(Object.isFrozen(WIRE_ERROR_CODES)).toBe(true)
  })

  it('keeps failure reasons separate from error codes', () => {
    expect(Object.isFrozen(WIRE_FAILURE_REASONS)).toBe(true)
    expect(WIRE_FAILURE_REASONS).not.toContain('INVALID_ARGUMENT')
  })
})
