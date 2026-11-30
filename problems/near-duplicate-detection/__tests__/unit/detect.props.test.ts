import { DISJOINT_SET_KINDS } from 'knotkit/disjoint-set'
import { layoutRows } from 'knotkit/testing'
import fc from 'fast-check'
import { describe, expect, test } from 'bun:test'
import { DISJOINT_SET_PRESETS, exhaustive, localitySensitiveHashing } from 'src'
import { oracle } from '../support/oracle'

const document = fc
  .array(fc.constantFrom('a', 'A', 'b', 'c', 'd'), { minLength: 3, maxLength: 9 })
  .map((words) => words.join(' '))
const corpus = fc.array(document, { maxLength: 8 })
const detectionOptions = fc.record({
  wordWindowLength: fc.integer({ min: 1, max: 3 }),
  similarityThreshold: fc.constantFrom(0, 0.25, 0.5, 0.75, 1),
})

describe.each(layoutRows(DISJOINT_SET_KINDS, DISJOINT_SET_PRESETS))('%s disjoint set', (_, createDisjointSet) => {
  test('exhaustive pairs and groups agree with the set oracle', () => {
    fc.assert(
      fc.property(corpus, detectionOptions, (documents, options) => {
        const result = exhaustive(options, createDisjointSet).detect(documents)

        expect({ pairs: result.pairs, groups: result.groups }).toEqual(
          oracle(documents, options.wordWindowLength, options.similarityThreshold),
        )
        expect(result.candidateCount).toBe((documents.length * Math.max(0, documents.length - 1)) / 2)
        expect(result.possiblePairCount).toBe(result.candidateCount)
      }),
    )
  })
})

const banding = { signatureSize: 16, seed: 42n, bandCount: 8, rowsPerBand: 2 }

test('the banded detector reports only exhaustive pairs with identical counts', () => {
  fc.assert(
    fc.property(corpus, detectionOptions, (documents, options) => {
      const exact = exhaustive(options).detect(documents)
      const banded = localitySensitiveHashing({ ...options, ...banding }).detect(documents)
      const exactPairs = new Set(exact.pairs.map((pair) => JSON.stringify(pair)))

      expect(banded.pairs.every((pair) => exactPairs.has(JSON.stringify(pair)))).toBe(true)
      expect(banded.candidateCount).toBeLessThanOrEqual(exact.candidateCount)
    }),
  )
})

const permutations = corpus.chain((documents) =>
  fc
    .shuffledSubarray(
      documents.map((_, index) => index),
      { minLength: documents.length, maxLength: documents.length },
    )
    .map((order) => ({ documents, order })),
)

test('both detectors commute with permuting documents', () => {
  fc.assert(
    fc.property(permutations, detectionOptions, ({ documents, order }, options) => {
      for (const detector of [exhaustive(options), localitySensitiveHashing({ ...options, ...banding })]) {
        const original = detector.detect(documents)
        const shuffled = detector.detect(order.map((index) => documents[index]))
        const pairs = shuffled.pairs
          .map(({ left, right, intersection, union }) => ({
            left: Math.min(order[left], order[right]),
            right: Math.max(order[left], order[right]),
            intersection,
            union,
          }))
          .toSorted((a, b) => a.left - b.left || a.right - b.right)
        const groups = shuffled.groups
          .map((group) => group.map((index) => order[index]).toSorted((a, b) => a - b))
          .toSorted((a, b) => a[0] - b[0])

        expect({ ...shuffled, pairs, groups }).toEqual<unknown>(original)
      }
    }),
  )
})
