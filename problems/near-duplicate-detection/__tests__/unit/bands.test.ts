import { expect, test } from 'bun:test'
import { localitySensitiveHashing } from 'src'
import { bandCandidates } from 'src/bands'
import { createSignature } from 'src/injectables'
import { signDocuments } from 'src/signatures'
import { wordWindowIds } from 'src/word-windows'

const options = {
  wordWindowLength: 1,
  similarityThreshold: 1,
  signatureSize: 64,
  seed: 42n,
  bandCount: 16,
  rowsPerBand: 4,
}

test('visits identical documents once and skips disjoint sets for the pinned seed', () => {
  const result = localitySensitiveHashing(options).detect(['one two', 'two one', 'three four'])

  expect(result.pairs).toEqual([{ left: 0, right: 1, intersection: 2, union: 2 }])
  expect(result.groups).toEqual([[0, 1]])
  expect(result.candidateCount).toBe(1)
})

test('a larger signature can be re-banded from the same prefix', () => {
  const documents = wordWindowIds(['a b c', 'a b c', 'a b d', 'a b e', 'f g h'], 1)
  const small = signDocuments(documents, createSignature(options))
  const large = signDocuments(documents, createSignature({ ...options, signatureSize: 128 }))
  const collect = (signatures: typeof small): readonly number[][] => {
    const pairs: number[][] = []

    bandCandidates(signatures, options)((left, right) => pairs.push([left, right]))
    return pairs
  }

  expect(collect(small)).toContainEqual([0, 1])
  expect(collect(large)).toEqual(collect(small))
})

test('checks the sketch geometry before rejecting excessive banding', () => {
  expect(() => localitySensitiveHashing({ ...options, signatureSize: 63, bandCount: 17 })).toThrow(
    expect.objectContaining({
      moduleName: 'knotkit/scalar-sketch',
      _tag: 'InvalidInputError',
      code: 'INVALID_SIGNATURE_SIZE',
    }),
  )
  expect(() => localitySensitiveHashing({ ...options, bandCount: 17 })).toThrow(
    expect.objectContaining({
      moduleName: '@knotkit/problem-near-duplicate-detection',
      _tag: 'InvalidInputError',
      code: 'BANDING_EXCEEDS_SIGNATURE',
    }),
  )
})
