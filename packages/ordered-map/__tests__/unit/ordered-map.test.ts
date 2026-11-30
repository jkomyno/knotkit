import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import { captureError, layoutRows } from 'knotkit/testing'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS, OrderedMapInvalidInputError } from '../../src'

describe.each(layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS))('%s', (_kind, create) => {
  function scores() {
    const map = create<number, string>(numberOrder)

    for (const key of [40, 10, 30, 20]) {
      map.set(key, `v${key}`)
    }

    return map
  }

  it('closes a walk when destructuring stops after the first entry', () => {
    const entries = scores().entries()
    const [first] = entries

    expect(first).toEqual([10, 'v10'])
    expect(entries.next().done).toBe(true)
  })

  it('preserves the first equivalent key and replaces its value', () => {
    const map = create<{ id: number }, string | undefined>((a, b) => a.id - b.id)
    const first = { id: 1 }

    map.set(first, 'first')
    map.set({ id: 1 }, undefined)
    expect(map.size).toBe(1)
    expect(map.at(0)[0]).toBe(first)
    expect(map.ceiling({ id: 1 })?.[0]).toBe(first)
    expect(map.has({ id: 1 })).toBe(true)
    expect(map.get(first)).toBeUndefined()
    expect(map.delete({ id: 2 })).toBe(false)
    expect(map.delete(first)).toBe(true)
    expect(map.size).toBe(0)
  })

  it('reads the ceiling and floor of stored, absent and out-of-range keys', () => {
    const map = scores()

    expect(map.ceiling(20)).toEqual([20, 'v20'])
    expect(map.ceiling(21)).toEqual([30, 'v30'])
    expect(map.ceiling(-5)).toEqual([10, 'v10'])
    expect(map.ceiling(41)).toBeUndefined()
    expect(map.floor(20)).toEqual([20, 'v20'])
    expect(map.floor(29)).toEqual([20, 'v20'])
    expect(map.floor(99)).toEqual([40, 'v40'])
    expect(map.floor(9)).toBeUndefined()
    const empty = create<number, string>(numberOrder)

    expect(empty.ceiling(0)).toBeUndefined()
    expect(empty.floor(0)).toBeUndefined()
  })

  it('walks open-ended and half-open ranges in both directions', () => {
    const map = scores()

    expect([...map.entries(25)]).toEqual([
      [30, 'v30'],
      [40, 'v40'],
    ])
    expect([...map.entries(50)]).toEqual([])
    expect([...map.entriesReverse()].map(([key]) => key)).toEqual([40, 30, 20, 10])
    expect([...map.entriesReverse(20)].map(([key]) => key)).toEqual([40, 30, 20])
    expect([...map.entriesReverse(15, 40)].map(([key]) => key)).toEqual([30, 20])
    expect([...map.entriesReverse(10, 11)].map(([key]) => key)).toEqual([10])
    expect([...map.entries(30, 30)]).toEqual([])
    expect([...map.entriesReverse(30, 30)]).toEqual([])
    expect([...map.entries(40, 10)]).toEqual([])
    expect([...map.entriesReverse(40, 10)]).toEqual([])
  })

  it('yields a fresh pair per step, so editing one cannot reach the map', () => {
    const map = scores()
    const [entry] = map.entries()

    expect(entry).not.toBe(map.at(0))
    expect(map.at(-1)).toEqual([40, 'v40'])
    expect(map.at(-4)).toEqual([10, 'v10'])
  })

  it('captures iterator validity when created and on resumption after the last yield', () => {
    const map = create<number, string>(numberOrder)
    const empty = map.entries()
    const emptyReverse = map.entriesReverse()

    map.set(1, 'one')
    expect(captureError(() => empty.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
    expect(captureError(() => emptyReverse.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
    const range = map.entries(1, 2)

    expect(range.next().value).toEqual([1, 'one'])
    map.set(1, 'again')
    expect(captureError(() => range.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
    const reverse = map.entriesReverse(1)

    expect(reverse.next().value).toEqual([1, 'again'])
    map.set(2, 'two')
    expect(captureError(() => reverse.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
    const full = map[Symbol.iterator]()

    map.delete(1)
    expect(captureError(() => full.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
  })

  it('keeps iterators valid across a failed deletion and leaves a finished iterator exhausted', () => {
    const map = scores()
    const forward = map.entries()
    const backward = map.entriesReverse()

    expect(map.delete(15)).toBe(false)
    expect([...forward]).toHaveLength(4)
    expect([...backward]).toHaveLength(4)
    map.set(50, 'v50')
    expect(forward.next()).toEqual({ done: true, value: undefined })
    expect(backward.next()).toEqual({ done: true, value: undefined })
  })

  it('reports an invalid position for empty, fractional and out-of-range reads', () => {
    const map = create<number, number>(numberOrder)

    expect(captureError(() => map.at(0))).toBeInstanceOf(OrderedMapInvalidInputError)
    map.set(1, 1)

    for (const index of [-2, 1, 0.5, -0.5, NaN, Infinity, -Infinity]) {
      expect(captureError(() => map.at(index))).toMatchObject({ code: 'INVALID_INDEX' })
    }
  })
})
