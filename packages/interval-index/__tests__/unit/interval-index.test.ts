import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import { compareBytes } from 'knotkit/key-encoding'
import { captureError, layoutRows } from 'knotkit/testing'
import { INTERVAL_INDEX_KINDS, IntervalIndexInvalidInputError, __INTERVAL_INDEX_LAYOUTS } from '../../src'

const key = (text: string): Uint8Array => new TextEncoder().encode(text)
const ids = (entries: Iterable<{ readonly id: number }>): number[] => Array.from(entries, (entry) => entry.id)

describe.each(layoutRows(INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS))('%s', (kind, create) => {
  it('reports its kind and starts empty', () => {
    const index = create<number, string>(numberOrder)

    expect(index.kind).toBe(kind)
    expect(index.size).toBe(0)
    expect([...index]).toEqual([])
    expect([...index.atPoint(0)]).toEqual([])
    expect([...index.overlapping(0, 10)]).toEqual([])
  })

  it('assigns monotonic ids that are never reused, including after clear', () => {
    const index = create<number, string>(numberOrder, [
      [5, 6, 'a'],
      [1, 2, 'b'],
    ])

    expect(index.add(0, 1, 'c')).toBe(2)
    expect(index.delete(2)).toBe(true)
    expect(index.add(0, 1, 'd')).toBe(3)
    index.clear()
    expect(index.size).toBe(0)
    expect(index.has(0)).toBe(false)
    expect(index.add(0, 1, 'e')).toBe(4)
  })

  it('matches a point interval only at its point', () => {
    const index = create<number, string>(numberOrder)
    const id = index.add(3, 3, 'point')

    expect(ids(index.atPoint(3))).toEqual([id])
    expect(ids(index.atPoint(2))).toEqual([])
    expect(ids(index.atPoint(4))).toEqual([])
    expect(ids(index.overlapping(0, 3))).toEqual([id])
    expect(ids(index.overlapping(3, 9))).toEqual([id])
    expect(ids(index.overlapping(4, 9))).toEqual([])
  })

  it('keeps identical intervals as distinct entries in id order', () => {
    const index = create<number, string>(numberOrder)
    const first = index.add(1, 4, 'x')
    const second = index.add(1, 4, 'x')
    const third = index.add(1, 4, 'y')

    expect(index.size).toBe(3)
    expect(ids(index.atPoint(2))).toEqual([first, second, third])
    expect(index.delete(second)).toBe(true)
    expect(index.delete(second)).toBe(false)
    expect(ids(index.overlapping(4, 4))).toEqual([first, third])
    expect(index.get(third)).toEqual({ id: third, start: 1, end: 4, value: 'y' })
  })

  it('treats touching endpoints as overlapping', () => {
    const index = create<number, string>(numberOrder)
    const left = index.add(1, 5, 'left')
    const right = index.add(5, 10, 'right')

    expect(ids(index.atPoint(5))).toEqual([left, right])
    expect(ids(index.overlapping(5, 5))).toEqual([left, right])
    expect(ids(index.overlapping(10, 12))).toEqual([right])
    expect(ids(index.overlapping(-3, 1))).toEqual([left])
  })

  it('yields entries in ascending (start, id) order regardless of insertion order', () => {
    const index = create<number, string>(numberOrder)

    index.add(7, 9, 'a')
    index.add(2, 20, 'b')
    index.add(7, 8, 'c')
    index.add(0, 1, 'd')
    expect([...index].map((entry) => [entry.start, entry.id])).toEqual([
      [0, 3],
      [2, 1],
      [7, 0],
      [7, 2],
    ])
    expect(index.entries).toBe(index[Symbol.iterator])
    expect(ids(index.overlapping(8, 30))).toEqual([1, 0, 2])
  })

  it('rejects an inverted interval on add, on construction, and on query, leaving the index intact', () => {
    const index = create<number, string>(numberOrder, [[1, 2, 'a']])
    const iterator = index.entries()
    const error = captureError(() => index.add(5, 4, 'inverted'))

    expect(error).toBeInstanceOf(IntervalIndexInvalidInputError)
    expect(error).toMatchObject({ code: 'INVALID_INTERVAL' })
    expect(captureError(() => index.overlapping(2, 1))).toMatchObject({ code: 'INVALID_INTERVAL' })
    expect(captureError(() => create<number, string>(numberOrder, [[3, 0, 'bad']]))).toMatchObject({
      code: 'INVALID_INTERVAL',
    })
    expect(index.size).toBe(1)
    expect(ids(iterator)).toEqual([0])
    expect(index.add(4, 5, 'next')).toBe(1)
  })

  it('refuses to advance an iterator after add, successful delete, or nonempty clear', () => {
    const index = create<number, string>(numberOrder, [
      [1, 2, 'a'],
      [3, 4, 'b'],
    ])
    const afterAdd = index.entries()

    expect(afterAdd.next().value?.id).toBe(0)
    index.add(0, 9, 'c')
    expect(captureError(() => afterAdd.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })

    const afterDelete = index.overlapping(0, 9)

    index.delete(1)
    expect(captureError(() => afterDelete.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })

    const afterMissedDelete = index.atPoint(1)

    expect(index.delete(99)).toBe(false)
    expect(ids(afterMissedDelete)).toEqual([2, 0])

    const afterClear = index[Symbol.iterator]()

    index.clear()
    expect(captureError(() => afterClear.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })

    const afterEmptyClear = index.entries()

    index.clear()
    expect([...afterEmptyClear]).toEqual([])
  })

  it('hands out frozen entries', () => {
    const index = create<number, { label: string }>(numberOrder)
    const id = index.add(1, 2, { label: 'a' })
    const entry = index.get(id)

    expect(Object.isFrozen(entry)).toBe(true)
    expect([...index.atPoint(1)][0]).toBe<unknown>(entry)
  })

  it('routes Uint8Array fence keys ordered by compareBytes', () => {
    const tables = create<Uint8Array, string>(compareBytes, [
      [key('apple'), key('cherry'), 'sst-1'],
      [key('banana'), key('date'), 'sst-2'],
      [key('fig'), key('grape'), 'sst-3'],
    ])

    expect([...tables.atPoint(key('blueberry'))].map((entry) => entry.value)).toEqual(['sst-1', 'sst-2'])
    expect([...tables.atPoint(key('cherry'))].map((entry) => entry.value)).toEqual(['sst-1', 'sst-2'])
    expect([...tables.atPoint(key('eggplant'))]).toEqual([])
    expect([...tables.overlapping(key('d'), key('fig'))].map((entry) => entry.value)).toEqual(['sst-2', 'sst-3'])
  })
})
