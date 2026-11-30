import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { invertedIndex } from '../../src'

describe('invertedIndex', () => {
  it('matches a direct record scan for all posting lists and a generated sequence of union queries', () => {
    const keyArb = fc.integer({ min: 0, max: 8 })
    const lists = fc.array(fc.array(keyArb, { maxLength: 8 }), { maxLength: 25 })

    fc.assert(
      fc.property(lists, lists, (records, queries) => {
        const index = invertedIndex(records, (keys) => keys)
        const ids = Array.from(records.keys())
        const keys = [...new Set(records.flat())]
        const expected = keys.map((key) => [key, ids.filter((id) => records[id].includes(key))])

        expect(index.recordCount).toBe(records.length)
        expect(index.size).toBe(keys.length)
        expect([...index.keys()]).toEqual(keys)
        expect(keys.map((key) => [key, [...index.postings(key)]])).toEqual(expected)
        expect([...index.entries()].map(([key, row]) => [key, [...row]])).toEqual(expected)

        for (const query of queries) {
          const result: number[] = []

          index.forEachAny(query, (id) => result.push(id))
          expect(result).toEqual(ids.filter((id) => records[id].some((key) => query.includes(key))))
        }
      }),
      { seed: 20261118, numRuns: 150 },
    )
  })
})
