import { prefixIndex } from 'knotkit/prefix-index'
import { termIndex } from 'knotkit/term-index'
import { captureError } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { PrefixIndexInvalidInputError } from '../../src'

describe('prefixIndex', () => {
  it('snapshots distinct keys and returns the first matches in UTF-16 order', () => {
    const input = ['cat', '', 'bat', 'car', 'ca', 'car']
    const index = prefixIndex(input.values())

    input.push('cab')

    expect(index.size).toBe(5)
    expect([...index]).toEqual(['', 'bat', 'ca', 'car', 'cat'])
    expect([...index.keys()]).toEqual([...index])
    expect([...index.keysWithPrefix('ca', 2)]).toEqual(['ca', 'car'])
    expect([...index.keysWithPrefix('', 2)]).toEqual(['', 'bat'])
    expect([...index.keysWithPrefix('ca', 0)]).toEqual([])
    expect([...index.keysWithPrefix('cas', 3)]).toEqual([])
    expect([...index.keysWithPrefix('z', 3)]).toEqual([])
    expect([...prefixIndex([]).keysWithPrefix('', 3)]).toEqual([])
  })

  it('handles prefixes ending in the highest code unit and matching a partial surrogate pair', () => {
    const index = prefixIndex(['\uffff\uffff', '😀', '\uffff', '😃', 'a\uffff', 'a\uffffx', 'b', 'é', 'e\u0301'])

    expect([...index.keysWithPrefix('\uffff', Number.MAX_SAFE_INTEGER)]).toEqual(['\uffff', '\uffff\uffff'])
    expect([...index.keysWithPrefix('a\uffff', 5)]).toEqual(['a\uffff', 'a\uffffx'])
    expect([...index.keysWithPrefix('\ud83d', 5)]).toEqual(['😀', '😃'])
    expect([...index.keysWithPrefix('é', 5)]).toEqual(['é'])
  })

  it('keeps independent prefixes and limits across interleaved iterators', () => {
    const index = prefixIndex(['a', 'ab', 'ac', 'b', 'ba'])
    const startsWithA = index.keysWithPrefix('a', 2)
    const startsWithB = index.keysWithPrefix('b', 2)

    expect(startsWithA.next().value).toBe('a')
    expect([...startsWithB]).toEqual(['b', 'ba'])
    expect([...startsWithA]).toEqual(['ab'])
    expect([...index.keysWithPrefix('a', 3)]).toEqual(['a', 'ab', 'ac'])
  })

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects a result limit of %s when called',
    (limit) => {
      const index = prefixIndex([])
      const error = captureError(() => index.keysWithPrefix('a', limit))

      expect(error).toBeInstanceOf(PrefixIndexInvalidInputError)
      expect(error).toMatchObject({ moduleName: 'knotkit/prefix-index', code: 'INVALID_LIMIT' })
    },
  )

  it('uses the expansion cap before querying exact postings in a term index', () => {
    const search = termIndex([['caching'], ['cache'], ['camera'], ['queue']], (tokens) => tokens)
    const vocabulary = prefixIndex(search.keys())
    const terms = [...vocabulary.keysWithPrefix('ca', 2)]

    expect(terms).toEqual(['cache', 'caching'])
    expect(search.search(terms).map(({ id }) => id)).toEqual([0, 1])
  })
})
