import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { captureError, scriptedRandomSource } from 'knotkit/testing'
import fc from 'fast-check'
import { indexedSkipListOrderedMap } from '../../src'
import { expectMatchesReference } from './helpers/reference'

describe('indexedSkipListOrderedMap', () => {
  it('spends random draws only on insertions', () => {
    const { source, drawsConsumed } = scriptedRandomSource([0, 0xffff_ffff])
    const map = indexedSkipListOrderedMap<{ id: number }, string>((a, b) => a.id - b.id, source)
    const first = { id: 1 }

    map.set(first, 'first')
    map.set({ id: 1 }, 'replaced')
    expect(map.delete({ id: 2 })).toBe(false)
    expect(drawsConsumed()).toBe(1)
    expect(map.delete(first)).toBe(true)
    map.set({ id: 1 }, 'again')
    expect(drawsConsumed()).toBe(2)
  })

  it('preserves entries and live iterators on a failed random draw', () => {
    for (const bad of [NaN, -1, 1, Infinity]) {
      let draw = 0
      const map = indexedSkipListOrderedMap<number, number>(numberOrder, () => (draw++ === 0 ? 0.5 : bad))

      map.set(1, 2)
      const iterator = map.entries()
      const reverse = map.entriesReverse()

      expect(captureError(() => map.set(0, 3))).toMatchObject({ code: 'INVALID_SOURCE_VALUE' })
      expect([...iterator]).toEqual([[1, 2]])
      expect([...reverse]).toEqual([[1, 2]])
      expect(map.size).toBe(1)
    }
  })

  it('keeps predecessor links and the tail consistent under any tower heights', () => {
    const op = fc.record({ set: fc.boolean(), key: fc.integer({ min: 0, max: 15 }) })

    fc.assert(
      fc.property(fc.array(op, { maxLength: 80 }), fc.integer(), (ops, seed) => {
        const map = indexedSkipListOrderedMap<number, number>(numberOrder, splitmix32(seed))
        const model = new Map<number, number>()

        for (const action of ops) {
          if (action.set) {
            map.set(action.key, action.key)
            model.set(action.key, action.key)
          } else {
            map.delete(action.key)
            model.delete(action.key)
          }
        }

        expectMatchesReference(map, model, numberOrder, [-1, 0, 7, 15, 16])
      }),
      { seed: 20261126, numRuns: 150 },
    )
  })
})
