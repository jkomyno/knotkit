import { numberOrder } from 'knotkit/heap'
import { captureError, layoutRows, scriptedRandomSource } from 'knotkit/testing'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS, OrderedMapInvalidInputError } from '../../src'

describe.each(layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS))('%s', (_kind, create) => {
  it('preserves the first equivalent key and spends draws only on insertions', () => {
    const { source, drawsConsumed } = scriptedRandomSource([0, 0xffff_ffff])
    const map = create<{ id: number }, string | undefined>((a, b) => a.id - b.id, source)
    const first = { id: 1 }
    map.set(first, 'first')
    map.set({ id: 1 }, undefined)
    expect(map.at(0)[0]).toBe(first)
    expect(map.has({ id: 1 })).toBe(true)
    expect(map.get(first)).toBeUndefined()
    expect(map.delete({ id: 2 })).toBe(false)
    expect(drawsConsumed()).toBe(1)
    expect(map.delete(first)).toBe(true)
    map.set({ id: 1 }, 'again')
    expect(drawsConsumed()).toBe(2)
  })

  it('preserves entries and live iterators on a failed random draw', () => {
    for (const bad of [NaN, -1, 1, Infinity]) {
      let draw = 0
      const map = create<number, number>(numberOrder, () => (draw++ === 0 ? 0.5 : bad))
      map.set(1, 2)
      const iterator = map.entries()
      expect(captureError(() => map.set(0, 3))).toMatchObject({ code: 'INVALID_SOURCE_VALUE' })
      expect([...iterator]).toEqual([[1, 2]])
      expect(map.size).toBe(1)
    }
  })

  it('captures iterator validity when created and on resumption after the last yield', () => {
    const map = create<number, string>(numberOrder)
    const empty = map.entries()
    map.set(1, 'one')
    expect(captureError(() => empty.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
    const range = map.entries(1, 2)
    expect(range.next().value).toEqual([1, 'one'])
    map.set(1, 'again')
    expect(captureError(() => range.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
    const full = map[Symbol.iterator]()
    map.delete(1)
    expect(captureError(() => full.next())).toMatchObject({ code: 'MODIFIED_DURING_ITERATION' })
  })

  it('reports an invalid position for empty, fractional and out-of-range reads', () => {
    const map = create<number, number>(numberOrder)
    expect(captureError(() => map.at(0))).toBeInstanceOf(OrderedMapInvalidInputError)
    map.set(1, 1)
    for (const index of [-2, 1, 0.5, NaN, Infinity]) {
      expect(captureError(() => map.at(index))).toMatchObject({ code: 'INVALID_INDEX' })
    }
  })
})
