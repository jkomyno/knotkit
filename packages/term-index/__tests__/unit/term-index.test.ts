import { captureError } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { termIndex, TermIndexInvalidInputError } from '../../src'

describe('termIndex', () => {
  it('reads a document stream once and keeps repeated terms and empty documents', () => {
    const buffers = [['red', 'blue', 'red'], [], ['blue']]
    const selected: number[] = []
    const index = termIndex(buffers.values(), (terms, id) => {
      selected.push(id)
      return terms
    })

    buffers[0].push('red')

    expect(selected).toEqual([0, 1, 2])
    expect([index.size, index.documentCount, index.tokenCount, index.averageDocumentLength]).toEqual([2, 3, 4, 4 / 3])
    expect([...index.keys()]).toEqual(['red', 'blue'])
    expect([...index.postings('red')]).toEqual([{ id: 0, count: 2 }])
    expect([...index.postings('blue')]).toEqual([
      { id: 0, count: 1 },
      { id: 2, count: 1 },
    ])
    expect(index.documentFrequency('blue')).toBe(2)
    expect(index.documentLength(1)).toBe(0)
    expect(index.documentLength(3)).toBeUndefined()
    expect(index.documentLength(0.5)).toBeUndefined()
  })

  it('ranks with corpus statistics, filters before the limit, and breaks ties by input ID', () => {
    const index = termIndex([['red', 'red'], ['red', 'blue'], ['red', 'blue'], ['blue']], (tokens) => tokens)
    const ranked = index.search(['red'])

    expect(ranked.map(({ id }) => id)).toEqual([0, 1, 2])
    const weight = Math.log1p(1.5 / 3.5)
    const normalization = 1.2 * (0.25 + (0.75 * 2) / 1.75)

    expect(ranked[0].score).toBeCloseTo((weight * 4.4) / (2 + normalization), 14)
    expect(index.search(['red', 'red', 'missing'])).toEqual(ranked)
    expect(index.search(['red'], { limit: 1, eligibleIds: new Set([2]) })).toEqual([ranked[2]])
    expect(index.search(['red'], { limit: 2 })).toEqual(ranked.slice(0, 2))
    expect(index.search(['red'], { limit: 0 })).toEqual([])
  })

  it('returns at most ten hits by default and accepts an explicit larger limit', () => {
    const index = termIndex(
      Array.from({ length: 12 }, () => ['red']),
      (tokens) => tokens,
    )

    expect(index.search(['red']).map(({ id }) => id)).toEqual(Array.from({ length: 10 }, (_, id) => id))
    expect(index.search(['red'], { limit: 12 })).toHaveLength(12)
  })

  it('handles an empty query, missing terms, and corpora without tokens', () => {
    const empty = termIndex([], () => [])
    const blank = termIndex([[]], (tokens) => tokens)
    const index = termIndex([['red']], (tokens) => tokens)

    expect(empty.averageDocumentLength).toBe(0)
    expect(blank.averageDocumentLength).toBe(0)
    expect(blank.documentCount).toBe(1)
    expect([...empty.postings('red')]).toEqual([])
    expect(index.documentFrequency('blue')).toBe(0)
    expect(empty.search(['red'])).toEqual([])
    expect(blank.search(['red'])).toEqual([])
    expect(index.search(['blue'])).toEqual([])
    expect(index.search([])).toEqual([])
  })

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'reports an invalid limit of %s',
    (limit) => {
      const index = termIndex([['red']], (tokens) => tokens)
      const error = captureError(() => index.search(['red'], { limit }))

      expect(error).toBeInstanceOf(TermIndexInvalidInputError)
      expect(error).toMatchObject({ code: 'INVALID_LIMIT', moduleName: 'knotkit/term-index' })
    },
  )

  it('rejects raw strings and sparse arrays as token inputs', () => {
    const index = termIndex([['red']], (tokens) => tokens)
    const raw = 'red' as unknown as readonly string[]
    const sparse: string[] = []

    sparse.length = 1

    for (const terms of [raw, sparse]) {
      const searchError = captureError(() => index.search(terms))
      const buildError = captureError(() => termIndex([terms], (tokens) => tokens))

      for (const error of [searchError, buildError]) {
        expect(error).toBeInstanceOf(TermIndexInvalidInputError)
        expect(error).toMatchObject({ code: 'INVALID_TERMS', moduleName: 'knotkit/term-index' })
      }
    }
  })
})
