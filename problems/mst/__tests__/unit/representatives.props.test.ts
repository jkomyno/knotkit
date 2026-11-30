import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { edgeOrder } from 'src/internal/edge-order'
import { lightestRepresentatives } from 'src/internal/representatives'

const itemsArb = fc.record({
  weights: fc.array(fc.integer({ min: -30, max: 30 }), { minLength: 0, maxLength: 60 }),
  groups: fc.array(fc.nat({ max: 8 }), { minLength: 60, maxLength: 60 }),
  admissible: fc.array(fc.boolean(), { minLength: 60, maxLength: 60 }),
  quota: fc.nat({ max: 10 }),
})

describe('lightestRepresentatives', () => {
  test('returns the quota lightest groups by their lightest admissible edge', () => {
    fc.assert(
      fc.property(itemsArb, ({ weights, groups, admissible, quota }) => {
        const ids = Int32Array.from(weights, (_weight, index) => index)
        const order = edgeOrder(Int32Array.from(weights))
        const items = [...ids]
        const rank = (left: number, right: number): number => (order.before(left, right) ? -1 : 1)
        const best = new Map<number, number>()

        for (const item of items.filter((candidate) => admissible[candidate]).toSorted(rank)) {
          if (!best.has(groups[item])) {
            best.set(groups[item], item)
          }
        }

        const expected = [...best.values()].toSorted(rank).slice(0, quota)
        const actual = lightestRepresentatives(
          items,
          quota,
          (item) => groups[item],
          (item) => admissible[item],
          ids,
          order,
        ).toSorted(rank)

        return JSON.stringify(actual) === JSON.stringify(expected)
      }),
    )
  })
})
