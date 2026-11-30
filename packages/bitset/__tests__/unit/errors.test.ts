import { describe, expect, it } from 'bun:test'
import {
  BITSET_ERROR_CODES,
  BITSET_INVALID_INPUT_ERROR_CODES,
  BITSET_PARSE_ERROR_CODES,
  BitsetInvalidInputError,
  BitsetParseError,
} from '../../src'

describe('error surface', () => {
  it('derives the aggregate list from both categories, in order', () => {
    expect(BITSET_ERROR_CODES).toStrictEqual([...BITSET_INVALID_INPUT_ERROR_CODES, ...BITSET_PARSE_ERROR_CODES])
    expect(new Set(BITSET_ERROR_CODES).size).toBe(BITSET_ERROR_CODES.length)
  })

  it('carries the package name and the category tag', () => {
    const invalid = new BitsetInvalidInputError('INVALID_ID', 'bad id')
    const parse = new BitsetParseError('INVALID_MAGIC', 'bad magic')

    expect(invalid).toMatchObject({ moduleName: 'knotkit/bitset', _tag: 'InvalidInputError', code: 'INVALID_ID' })
    expect(parse).toMatchObject({ moduleName: 'knotkit/bitset', _tag: 'ParseError', code: 'INVALID_MAGIC' })
    expect(invalid.name).toBe('BitsetInvalidInputError')
    expect(parse.name).toBe('BitsetParseError')
  })

  it('lists every shared wire failure reason beside its own parse codes', () => {
    for (const code of ['INVALID_MAGIC', 'TRUNCATED_PAYLOAD', 'DECODE_BUDGET_EXCEEDED', 'UNSTABLE_BUFFER']) {
      expect(BITSET_PARSE_ERROR_CODES).toContain<unknown>(code)
    }
  })
})
