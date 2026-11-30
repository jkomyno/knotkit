import { WIRE_FAILURE_REASONS } from 'knotkit/wire'
import { describe, expect, it } from 'bun:test'

import {
  CAS_ERROR_CODES,
  CAS_INVALID_INPUT_ERROR_CODES,
  CAS_PARSE_ERROR_CODES,
  CasInvalidInputError,
  CasParseError,
} from '../../src'

describe('CasInvalidInputError', () => {
  it('carries a closed package-scoped code', () => {
    const error = new CasInvalidInputError('INVALID_ADDRESS', 'bad address')

    expect(error).toMatchObject({
      _tag: 'InvalidInputError',
      code: 'INVALID_ADDRESS',
      moduleName: 'knotkit/cas',
    })
    expect(Object.isFrozen(CAS_INVALID_INPUT_ERROR_CODES)).toBe(true)
  })
})

describe('CasParseError', () => {
  it('carries a closed package-scoped code, and covers every wire failure', () => {
    const error = new CasParseError('ADDRESS_MISMATCH', 'mismatch')

    expect(error).toMatchObject({
      _tag: 'ParseError',
      code: 'ADDRESS_MISMATCH',
      moduleName: 'knotkit/cas',
    })
    expect(CAS_PARSE_ERROR_CODES).toContain('INVALID_MAGIC')
    expect(CAS_PARSE_ERROR_CODES).toContain('INTEGRITY_MISMATCH')
    expect(CAS_PARSE_ERROR_CODES).toHaveLength(WIRE_FAILURE_REASONS.length + 2)
    expect(Object.isFrozen(CAS_PARSE_ERROR_CODES)).toBe(true)
  })

  it('derives the aggregate list from both category lists, in category order', () => {
    expect(CAS_ERROR_CODES).toEqual([...CAS_INVALID_INPUT_ERROR_CODES, ...CAS_PARSE_ERROR_CODES])
    expect(Object.isFrozen(CAS_ERROR_CODES)).toBe(true)
  })
})
