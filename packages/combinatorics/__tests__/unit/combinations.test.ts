import { describe, expect, it } from 'bun:test'
import { combinations } from '../../src'

const invalidCount = expect.objectContaining({
  moduleName: 'knotkit/combinatorics',
  _tag: 'InvalidInputError',
  code: 'INVALID_COUNT',
})

describe('combinations', () => {
  it('yields every combination of 2 from 4 items in lexicographic order', () => {
    expect([...combinations(4, 2)]).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ])
  })

  it('yields one empty combination when k is 0 and none when k exceeds n', () => {
    expect([...combinations(3, 0)]).toEqual([[]])
    expect([...combinations(0, 0)]).toEqual([[]])
    expect([...combinations(2, 3)]).toEqual([])
  })

  it('yields arrays the caller can keep and change', () => {
    const iterator = combinations(3, 2)
    const first = iterator.next().value ?? []

    first[0] = 9

    expect(iterator.next().value).toEqual([0, 2])
    expect(first).toEqual([9, 1])
  })

  it('rejects a combination longer than an array can hold, unless k exceeds n', () => {
    expect(() => combinations(2 ** 32, 2 ** 32)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/combinatorics', code: 'COUNT_TOO_LARGE' }),
    )
    expect([...combinations(2 ** 32 - 1, 2 ** 32)]).toEqual([])
  })

  it('types the finished iterator result as void, so a caller narrows done before reading the combination', () => {
    const result = combinations(0, 1).next()

    // @ts-expect-error The value is void once the iterator is done.
    expect(() => result.value.push(1)).toThrow(TypeError)
    expect(result).toEqual({ done: true, value: undefined })
  })

  it('checks its arguments before iteration starts', () => {
    for (const invalid of [-1, 1.5, Number.NaN, 2 ** 53]) {
      expect(() => combinations(invalid, 0)).toThrowError(invalidCount)
      expect(() => combinations(4, invalid)).toThrowError(invalidCount)
    }
  })
})
