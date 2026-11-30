import { layoutRows } from 'knotkit/testing'
import { expect, test } from 'bun:test'
import { CANDIDATE_GENERATION_KINDS, __CANDIDATE_GENERATION_LAYOUTS } from 'src'

test('constructs each kind through its frozen layout table', () => {
  expect(Object.isFrozen(CANDIDATE_GENERATION_KINDS)).toBe(true)
  expect(Object.isFrozen(__CANDIDATE_GENERATION_LAYOUTS)).toBe(true)
  expect(Object.keys(__CANDIDATE_GENERATION_LAYOUTS)).toEqual<unknown>(CANDIDATE_GENERATION_KINDS)
  const options = {
    wordWindowLength: 1,
    similarityThreshold: 0.5,
    signatureSize: 16,
    seed: 0n,
    bandCount: 4,
    rowsPerBand: 4,
  }

  for (const [kind, createDetector] of layoutRows(CANDIDATE_GENERATION_KINDS, __CANDIDATE_GENERATION_LAYOUTS)) {
    expect(createDetector(options).kind).toBe(kind)
  }
})
