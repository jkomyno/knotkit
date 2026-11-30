import { describe, expect, it } from 'bun:test'
import {
  WORD_LADDER_ERROR_CODES,
  WORD_LADDER_INVALID_INPUT_ERROR_CODES,
  WORD_LADDER_PARSE_ERROR_CODES,
  WordLadderInvalidInputError,
  WordLadderParseError,
} from 'src'

describe('WORD_LADDER_ERROR_CODES', () => {
  it('derives the aggregate list from the two category lists, invalid input first', () => {
    expect([...WORD_LADDER_ERROR_CODES]).toEqual([
      ...WORD_LADDER_INVALID_INPUT_ERROR_CODES,
      ...WORD_LADDER_PARSE_ERROR_CODES,
    ])
  })

  it('names the rule each code reports', () => {
    expect([...WORD_LADDER_PARSE_ERROR_CODES]).toEqual(['PARSE_ERROR'])
    expect([...WORD_LADDER_INVALID_INPUT_ERROR_CODES]).toEqual([
      'INVALID_DICTIONARY',
      'INVALID_VERTEX',
      'VERTEX_COUNT_MISMATCH',
      'UNKNOWN_WORD',
      'MAX_CAPACITY_EXCEEDED',
    ])
  })

  it('exports the two throwing classes under the package name', () => {
    const parse = new WordLadderParseError('PARSE_ERROR', 'malformed word list')
    const invalid = new WordLadderInvalidInputError('INVALID_VERTEX', 'no such vertex')

    expect(parse).toBeInstanceOf(WordLadderParseError)
    expect(parse.moduleName).toBe('@knotkit/problem-word-ladder')
    expect(parse._tag).toBe('ParseError')
    expect(invalid).toBeInstanceOf(WordLadderInvalidInputError)
    expect(invalid.moduleName).toBe('@knotkit/problem-word-ladder')
    expect(invalid._tag).toBe('InvalidInputError')
  })
})
