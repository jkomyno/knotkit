import { numberOrder } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { layoutRows } from 'knotkit/testing'
import fc from 'fast-check'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS } from '../../src'

describe.each(layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS))('%s', (_kind, create) => {
  it('matches a sorted map throughout generated writes, replacements and deletions', () => {
    const key = fc.integer({ min: -12, max: 12 })
    const op = fc.record({ set: fc.boolean(), key, value: fc.integer() })
    fc.assert(
      fc.property(fc.array(op, { maxLength: 100 }), fc.integer(), fc.boolean(), (ops, seed, reverse) => {
        const order = reverse ? (a: number, b: number) => b - a : numberOrder
        const map = create<number, number>(order, splitmix32(seed))
        const model = new Map<number, number>()
        for (const action of ops) {
          if (action.set) {
            model.set(action.key, action.value)
            map.set(action.key, action.value)
          } else {
            model.delete(action.key)
            map.delete(action.key)
          }
          const sorted = [...model].toSorted(([a], [b]) => order(a, b))
          expect(map.size).toBe(sorted.length)
          expect([...map]).toEqual(sorted)
          expect(map.get(action.key)).toBe(model.get(action.key))
          expect(map.has(action.key)).toBe(model.has(action.key))
          expect(map.rank(action.key)).toBe(sorted.filter(([k]) => order(k, action.key) <= 0).length)
          for (const [i, entry] of sorted.entries()) {
            expect(map.at(i)).toEqual(entry)
            expect(map.at(i - map.size)).toEqual(entry)
          }
          expect([...map.entries(action.key, 3)]).toEqual(
            sorted.filter(([k]) => order(k, action.key) >= 0 && order(k, 3) < 0),
          )
        }
      }),
      { seed: 20261119, numRuns: 350 },
    )
  })
})
