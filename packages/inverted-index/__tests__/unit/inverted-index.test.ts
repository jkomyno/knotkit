import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { invertedIndex } from '../../src'

describe('invertedIndex', () => {
  it('consumes a one-shot input and each projection once, assigning IDs to empty records too', () => {
    const calls: number[] = []
    const records = [['b', 'a', 'b'], [], ['a'], ['b']].values()
    const index = invertedIndex(records, (keys, id) => {
      calls.push(id)
      return keys.values()
    })

    expect(calls).toEqual([0, 1, 2, 3])
    expect(index.recordCount).toBe(4)
    expect(index.size).toBe(2)
    expect([...index.keys()]).toEqual(['b', 'a'])
    expect(index[Symbol.iterator]).toBe(index.entries)
    const entries = Array.from(index)

    expect(entries.map(([key, ids]) => [key, [...ids]])).toEqual([
      ['b', [0, 3]],
      ['a', [0, 2]],
    ])
    expect([...index.postings('missing')]).toEqual([])
  })

  it('uses Map equality for keys, including object identity, zero and NaN', () => {
    const first = {}
    const second = {}
    const records: unknown[][] = [
      [first, NaN, -0, undefined],
      [second, +0, NaN],
    ]
    const index = invertedIndex(records, (keys) => keys)

    expect(index.size).toBe(5)
    expect([...index.postings(first)]).toEqual([0])
    expect([...index.postings(second)]).toEqual([1])
    expect([...index.postings({})]).toEqual([])
    expect([...index.postings(NaN)]).toEqual([0, 1])
    expect([...index.postings(-0)]).toEqual([0, 1])
    expect([...index.postings(undefined)]).toEqual([0])
  })

  it('captures membership at build time and gives each traversal its own position', () => {
    const records = [['x'], ['x']]
    const index = invertedIndex(records, (keys) => keys)

    records[1].pop()
    const first = index.postings('x')
    const second = index.postings('x')

    expect(first.next().value).toBe(0)
    expect([...second]).toEqual([0, 1])
    expect([...first]).toEqual([1])
  })

  it('closes a postings iterator on early exit and allows a fresh traversal', () => {
    const index = invertedIndex([['x'], ['x']], (keys) => keys)
    const postings = index.postings('x')
    const [first] = postings

    expect(first).toBe(0)
    expect(postings.next()).toEqual({ done: true, value: undefined })
    expect([...index.postings('x')]).toEqual([0, 1])
  })

  it('preserves the outer union cursor when a visitor starts another union', () => {
    const index = invertedIndex([['a'], ['b', 'a'], ['b'], [], ['a']], (keys) => keys)
    const outer: number[] = []
    const inner: number[] = []

    index.forEachAny(['missing', 'b', 'a', 'b'].values(), (id) => {
      outer.push(id)

      if (id === 1) {
        index.forEachAny(['a'], (other) => inner.push(other))
      }
    })
    expect(outer).toEqual([0, 1, 2, 4])
    expect(inner).toEqual([0, 1, 4])
  })

  it('propagates caller failures and permits a new traversal after a visitor throws', () => {
    const failure = new RangeError('stopped')
    const fail = (): never => {
      throw failure
    }
    const unreadable = { [Symbol.iterator]: fail }

    expect(captureError(() => invertedIndex([0], fail))).toBe(failure)
    expect(captureError(() => invertedIndex(unreadable, () => []))).toBe(failure)
    expect(captureError(() => invertedIndex([0], () => unreadable))).toBe(failure)
    const index = invertedIndex([[1], [1, 2]], (keys) => keys)

    expect(captureError(() => index.forEachAny([1, 2], fail))).toBe(failure)
    expect(captureError(() => index.forEachAny(unreadable, () => {}))).toBe(failure)
    const ids: number[] = []

    index.forEachAny([1, 2], (id) => ids.push(id))
    expect(ids).toEqual([0, 1])
  })

  it('reads the final list when the exclusive end reaches 65,536 with narrow IDs', () => {
    const records = Array.from({ length: 32_768 }, () => ['first', 'last'])
    const index = invertedIndex(records, (keys) => keys)

    expect([...index.postings('last')]).toEqual(Array.from(records.keys()))
  })

  it('preserves record ID 65,536 in a short posting list', () => {
    const records = Array.from({ length: 65_537 }, (_, id) => id)
    const index = invertedIndex(records, (id) => (id === 65_536 ? [1] : []))

    expect([...index.postings(1)]).toEqual([65_536])
    const ids: number[] = []

    index.forEachAny([1, 1], (id) => ids.push(id))
    expect(ids).toEqual([65_536])
  })
})
