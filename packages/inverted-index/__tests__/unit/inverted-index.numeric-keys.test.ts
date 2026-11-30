import { describe, expect, it } from 'bun:test'
import { invertedIndex } from '../../src'

describe('invertedIndex', () => {
  it('treats zero-based integer keys as exact Map keys when iterating and querying', () => {
    const index = invertedIndex<unknown[], unknown>([[-0, 1, 1], [2, 0], [1]], (keys) => keys)

    expect([...index.keys()]).toEqual([0, 1, 2])
    expect(Array.from(index, ([key, ids]) => [key, [...ids]])).toEqual([
      [0, [0, 1]],
      [1, [0, 2]],
      [2, [1]],
    ])
    const found: number[] = []

    index.forEachAny(['0', NaN, -1, 0.5, 3, -0], (id) => found.push(id))
    expect(found).toEqual([0, 1])
  })

  it('keeps first-seen key order when sparse and nonnumeric keys follow a contiguous prefix', () => {
    const records = [
      [0, 1],
      [3, '2'],
      [2, NaN, 3, 0],
    ]
    const index = invertedIndex(records, (keys) => keys)

    expect([...index.keys()]).toEqual([0, 1, 3, '2', 2, NaN])
    expect([...index.postings(3)]).toEqual([1, 2])
    expect([...index.postings('2')]).toEqual([1])
    expect([...index.postings(2)]).toEqual([2])
    expect([...index.postings(NaN)]).toEqual([2])
  })

  it('stops treating integers as their own ordinals once a key skips the next integer', () => {
    const index = invertedIndex([[0, 1, 3]], (keys) => keys)

    expect([...index.keys()]).toEqual([0, 1, 3])
    expect([...index.postings(2)]).toEqual([])
    expect([...index.postings(3)]).toEqual([0])
    const found: number[] = []

    index.forEachAny([2], (id) => found.push(id))
    expect(found).toEqual([])
  })
})
