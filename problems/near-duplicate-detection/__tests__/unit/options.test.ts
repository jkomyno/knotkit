import { captureError } from 'knotkit/testing'
import { describe, expect, test } from 'bun:test'
import { exhaustive, localitySensitiveHashing } from 'src'

const invalidOptions = {
  moduleName: '@knotkit/problem-near-duplicate-detection',
  _tag: 'InvalidInputError',
  code: 'INVALID_OPTIONS',
}

describe('detection options', () => {
  test.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects word window length %s', (wordWindowLength) => {
    expect(captureError(() => exhaustive({ wordWindowLength, similarityThreshold: 0.5 }))).toMatchObject(invalidOptions)
  })

  test.each([-0.01, 1.01, Number.NaN, Infinity])('rejects similarity threshold %s', (similarityThreshold) => {
    expect(captureError(() => exhaustive({ wordWindowLength: 1, similarityThreshold }))).toMatchObject(invalidOptions)
  })

  test.each([
    { bandCount: 0, rowsPerBand: 1 },
    { bandCount: 1, rowsPerBand: 1.5 },
  ])('rejects invalid banding options %j', (banding) => {
    const options = { wordWindowLength: 1, similarityThreshold: 0.5, signatureSize: 64, seed: 0n, ...banding }

    expect(captureError(() => localitySensitiveHashing(options))).toMatchObject(invalidOptions)
  })
})
