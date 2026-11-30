import { describe, expect, it } from 'bun:test'
import {
  GRAPH_ERROR_CODES,
  GRAPH_INVALID_INPUT_ERROR_CODES,
  GRAPH_PARSE_ERROR_CODES,
  GraphInvalidInputError,
  GraphParseError,
} from '../../src'

describe('error surface', () => {
  it('derives the aggregate list from both categories, in order', () => {
    expect(GRAPH_ERROR_CODES).toStrictEqual([...GRAPH_INVALID_INPUT_ERROR_CODES, ...GRAPH_PARSE_ERROR_CODES])
    expect(new Set(GRAPH_ERROR_CODES).size).toBe(GRAPH_ERROR_CODES.length)
  })

  it('carries the package name and the category tag', () => {
    const invalid = new GraphInvalidInputError('INVALID_VERTEX', 'bad vertex')
    const parse = new GraphParseError('INVALID_MAGIC', 'bad magic')

    expect(invalid).toMatchObject({ moduleName: 'knotkit/graph', _tag: 'InvalidInputError', code: 'INVALID_VERTEX' })
    expect(parse).toMatchObject({ moduleName: 'knotkit/graph', _tag: 'ParseError', code: 'INVALID_MAGIC' })
    expect(invalid.name).toBe('GraphInvalidInputError')
    expect(parse.name).toBe('GraphParseError')
  })

  it('lists every shared wire failure reason beside its own parse codes', () => {
    for (const code of ['INVALID_MAGIC', 'TRUNCATED_PAYLOAD', 'DECODE_BUDGET_EXCEEDED', 'UNSTABLE_BUFFER']) {
      expect(GRAPH_PARSE_ERROR_CODES).toContain<unknown>(code)
    }
  })
})
