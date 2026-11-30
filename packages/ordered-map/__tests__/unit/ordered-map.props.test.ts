import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import { layoutRows } from 'knotkit/testing'
import fc from 'fast-check'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS } from '../../src'
import { expectMatchesReference } from './helpers/reference'

describe.each(layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS))('%s', (_kind, create) => {
  it('matches a sorted map throughout generated writes, replacements and deletions', () => {
    const key = fc.integer({ min: -12, max: 12 })
    const op = fc.record({ set: fc.boolean(), key, value: fc.integer() })

    fc.assert(
      fc.property(fc.array(op, { maxLength: 100 }), key, fc.boolean(), (ops, probe, reverse) => {
        const order = reverse ? (a: number, b: number) => b - a : numberOrder
        const map = create<number, number>(order)
        const model = new Map<number, number>()

        for (const action of ops) {
          let removed = [false, false]

          if (action.set) {
            model.set(action.key, action.value)
            map.set(action.key, action.value)
          } else {
            removed = [map.delete(action.key), model.delete(action.key)]
          }

          expect(removed[0]).toBe(removed[1])
          expectMatchesReference(map, model, order, [action.key, probe, 3])
        }
      }),
      { seed: 20261119, numRuns: 250 },
    )
  })

  it('walks the same entries forward and backward for every pair of bounds', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 40 }), { maxLength: 30 }), (keys) => {
        const map = create<number, string>(numberOrder)
        const model = new Map<number, string>()

        for (const key of keys) {
          map.set(key, `v${key}`)
          model.set(key, `v${key}`)
        }

        expectMatchesReference(map, model, numberOrder, [-1, 0, 7, 20, 20.5, 40, 41])
      }),
      { seed: 20261126, numRuns: 100 },
    )
  })
})
