import { captureError } from '@knotkit/testing'
import { describe, expect, test } from 'vitest'
import { exhaustive, localitySensitiveHashing } from 'src'

const invalidOptions = {
  packageName: '@knotkit/problem-near-duplicate-detection',
  _tag: 'InvalidInputError',
  code: 'INVALID_OPTIONS',
}

describe('detection options', () => {
  test.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects shingle length %s', (shingleLength) => {
    expect(captureError(() => exhaustive({ shingleLength, similarityThreshold: 0.5 }))).toMatchObject(invalidOptions)
  })

  test.each([-0.01, 1.01, Number.NaN, Infinity])('rejects similarity threshold %s', (similarityThreshold) => {
    expect(captureError(() => exhaustive({ shingleLength: 1, similarityThreshold }))).toMatchObject(invalidOptions)
  })

  test.each([
    { bandCount: 0, rowsPerBand: 1 },
    { bandCount: 1, rowsPerBand: 1.5 },
  ])('rejects invalid banding options %j', (banding) => {
    const options = { shingleLength: 1, similarityThreshold: 0.5, signatureSize: 64, seed: 0n, ...banding }
    expect(captureError(() => localitySensitiveHashing(options))).toMatchObject(invalidOptions)
  })
})
