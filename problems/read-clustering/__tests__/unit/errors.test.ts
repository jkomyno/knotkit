import { describe, expect, it } from 'bun:test'
import {
  READ_CLUSTERING_ERROR_CODES,
  READ_CLUSTERING_INVALID_INPUT_ERROR_CODES,
  READ_CLUSTERING_PARSE_ERROR_CODES,
  ReadClusteringInvalidInputError,
  ReadClusteringParseError,
} from 'src'

describe('READ_CLUSTERING_ERROR_CODES', () => {
  it('derives the aggregate list from the two category lists, invalid input first', () => {
    expect([...READ_CLUSTERING_ERROR_CODES]).toEqual([
      ...READ_CLUSTERING_INVALID_INPUT_ERROR_CODES,
      ...READ_CLUSTERING_PARSE_ERROR_CODES,
    ])
    expect([...READ_CLUSTERING_INVALID_INPUT_ERROR_CODES]).toEqual(['INVALID_READ', 'INVALID_OPTIONS'])
    expect([...READ_CLUSTERING_PARSE_ERROR_CODES]).toEqual(['PARSE_ERROR'])
  })

  it('exports the two throwing classes under the package name', () => {
    const parse = new ReadClusteringParseError('PARSE_ERROR', 'malformed record')
    const invalid = new ReadClusteringInvalidInputError('INVALID_OPTIONS', 'bad option')

    expect(parse).toBeInstanceOf(ReadClusteringParseError)
    expect(parse).toMatchObject({ moduleName: '@knotkit/problem-read-clustering', _tag: 'ParseError' })
    expect(invalid).toBeInstanceOf(ReadClusteringInvalidInputError)
    expect(invalid).toMatchObject({ moduleName: '@knotkit/problem-read-clustering', _tag: 'InvalidInputError' })
  })
})
