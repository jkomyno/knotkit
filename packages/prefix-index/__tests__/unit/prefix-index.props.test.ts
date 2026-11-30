import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { prefixIndex } from '../../src'

describe('prefixIndex', () => {
  it('matches a sorted vocabulary scan for arbitrary prefixes and limits', () => {
    const part = fc.constantFrom('a', 'b', '\u0000', '\uffff', 'é', '😀', '\ud83d')
    const key = fc.array(part, { maxLength: 6 }).map((parts) => parts.join(''))
    const query = fc.tuple(key, fc.nat({ max: 8 }), fc.nat({ max: 20 }))

    fc.assert(
      fc.property(fc.array(key, { maxLength: 48 }), fc.array(query, { maxLength: 12 }), (input, queries) => {
        const expected = [...new Set(input)].toSorted()
        const index = prefixIndex(input.values())

        expect(index.size).toBe(expected.length)
        expect([...index.keys()]).toEqual(expected)

        for (const [sample, length, limit] of queries) {
          const prefix = sample.slice(0, length)

          expect([...index.keysWithPrefix(prefix, limit)]).toEqual(
            expected.filter((term) => term.startsWith(prefix)).slice(0, limit),
          )
        }
      }),
      { seed: 20261122, numRuns: 250 },
    )
  })
})
