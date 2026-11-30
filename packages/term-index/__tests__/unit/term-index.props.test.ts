import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { termIndex } from '../../src'
import { scanBm25 } from '../helpers/document-scan'

describe('termIndex', () => {
  it('matches a document scan for counted postings, corpus statistics, and ranked queries', () => {
    const tokenArb = fc.constantFrom('alpha', 'beta', 'gamma', 'delta')
    const documents = fc.array(fc.array(tokenArb, { maxLength: 9 }), { maxLength: 24 })
    const queries = fc.array(fc.array(fc.oneof(tokenArb, fc.constant('missing')), { maxLength: 9 }), { maxLength: 6 })
    const eligibility = fc.array(fc.integer({ min: 0, max: 25 }), { maxLength: 16 })

    fc.assert(
      fc.property(documents, queries, eligibility, fc.integer({ min: 0, max: 25 }), (docs, terms, eligible, limit) => {
        const index = termIndex(docs, (tokens) => tokens)
        const keys = [...new Set(docs.flat())]
        const eligibleIds = new Set(eligible)

        expect([...index.keys()]).toEqual(keys)
        expect(index.size).toBe(keys.length)
        expect(index.documentCount).toBe(docs.length)
        expect(index.tokenCount).toBe(docs.flat().length)
        expect(index.averageDocumentLength).toBe(docs.length === 0 ? 0 : docs.flat().length / docs.length)
        expect(docs.map((_, id) => index.documentLength(id))).toEqual(docs.map((tokens) => tokens.length))

        for (const key of [...keys, 'missing']) {
          const row = docs
            .map((tokens, id) => ({ id, count: tokens.filter((token) => token === key).length }))
            .filter(({ count }) => count > 0)

          expect([...index.postings(key)]).toEqual(row)
          expect(index.documentFrequency(key)).toBe(row.length)
        }

        for (const query of terms) {
          for (const filter of [undefined, eligibleIds]) {
            const options = filter === undefined ? { limit } : { limit, eligibleIds: filter }
            const hits = index.search(query, options)
            const expected = scanBm25(docs, query, limit, filter)

            expect(hits.map(({ id }) => id)).toEqual(expected.map(({ id }) => id))

            for (const [i, hit] of hits.entries()) {
              expect(hit.score).toBeCloseTo(expected[i].score, 13)
            }

            expect(index.search(query.toReversed(), options)).toEqual(hits)
          }
        }
      }),
      { seed: 20261122, numRuns: 250 },
    )
  })
})
