import { expect, test } from 'vitest'
import { CANDIDATE_GENERATION_KINDS, CANDIDATE_GENERATION_LAYOUTS } from 'src'

test('constructs each kind through its frozen layout table', () => {
  expect(Object.isFrozen(CANDIDATE_GENERATION_KINDS)).toBe(true)
  expect(Object.isFrozen(CANDIDATE_GENERATION_LAYOUTS)).toBe(true)
  expect(Object.keys(CANDIDATE_GENERATION_LAYOUTS)).toEqual(CANDIDATE_GENERATION_KINDS)
  const options = {
    wordWindowLength: 1,
    similarityThreshold: 0.5,
    signatureSize: 16,
    seed: 0n,
    bandCount: 4,
    rowsPerBand: 4,
  }
  for (const kind of CANDIDATE_GENERATION_KINDS) {
    expect(CANDIDATE_GENERATION_LAYOUTS[kind](options).kind).toBe(kind)
  }
})
