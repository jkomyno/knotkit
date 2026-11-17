import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BITSET_MAX_BOUND, BITSET_MAX_ID } from 'src'
import { factories, sortedIds } from './helpers/harness'

const idArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 300_000 })

const idsArb: fc.Arbitrary<readonly number[]> = fc.array(idArb, { maxLength: 40 })

describe.each(factories)('%s order statistics', (_, create) => {
  it('agrees with a sorted array of the same ids', () => {
    fc.assert(
      fc.property(idsArb, (ids) => {
        const bitset = create({ items: ids })
        const expected = sortedIds(new Set(ids))

        expect(bitset.size).toBe(expected.length)
        for (let index = 0; index < expected.length; index += 1) {
          expect(bitset.at(index)).toBe(expected[index])
          expect(bitset.at(index - expected.length)).toBe(expected[index])
        }

        expect(() => bitset.at(expected.length)).toThrow(/position/)
        expect(() => bitset.at(-expected.length - 1)).toThrow(/position/)

        for (const id of ids) {
          const below = expected.filter((value) => value <= id).length
          expect(bitset.rank(id)).toBe(below)
        }

        expect(bitset.rank(BITSET_MAX_ID)).toBe(expected.length)
      }),
      { numRuns: 40 },
    )
  })

  it('keeps at and rank as inverses for every stored id', () => {
    fc.assert(
      fc.property(idsArb, (ids) => {
        const bitset = create({ items: ids })
        const unique = [...new Set(ids)]

        for (const id of unique) {
          const rank = bitset.rank(id)
          expect(rank).toBeGreaterThan(0)
          expect(bitset.at(rank - 1)).toBe(id)
        }
      }),
      { numRuns: 40 },
    )
  })

  it('finds the next stored id at or above a bound, for every bound', () => {
    fc.assert(
      fc.property(idsArb, fc.array(idArb, { minLength: 1, maxLength: 20 }), (ids, bounds) => {
        const bitset = create({ items: ids })
        const expected = sortedIds(new Set(ids))

        for (const bound of bounds) {
          const found = expected.find((id) => id >= bound)
          expect(bitset.ceiling(bound)).toStrictEqual(found)
        }

        expect(bitset.ceiling(BITSET_MAX_BOUND)).toBeUndefined()
      }),
      { numRuns: 40 },
    )
  })
})
