import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import {
  COMBINATORICS_MAX_COUNT,
  CombinatoricsInvalidInputError,
  bellNumber,
  binomialCoefficient,
  factorial,
  logBellNumber,
  logBinomialCoefficient,
  logFactorial,
  logStirlingFirstKind,
  logStirlingSecondKind,
  stirlingFirstKind,
  stirlingFirstKindRow,
  stirlingSecondKind,
  stirlingSecondKindRow,
} from '../../src'

const moduleName = 'knotkit/combinatorics'
const invalidCount = expect.objectContaining({ moduleName, _tag: 'InvalidInputError', code: 'INVALID_COUNT' })
const countTooLarge = expect.objectContaining({ moduleName, _tag: 'InvalidInputError', code: 'COUNT_TOO_LARGE' })
const boundedSingleCounts = { factorial, bellNumber, logBellNumber, stirlingFirstKindRow, stirlingSecondKindRow }
const boundedPairCounts = {
  binomialCoefficient,
  stirlingFirstKind,
  logStirlingFirstKind,
  stirlingSecondKind,
  logStirlingSecondKind,
}

describe('CombinatoricsInvalidInputError', () => {
  it('exports the input error class', () => {
    expect(captureError(() => factorial(-1))).toBeInstanceOf(CombinatoricsInvalidInputError)
  })

  it.each(Object.entries({ ...boundedSingleCounts, logFactorial }))('%s validates its count', (_, count) => {
    for (const invalid of [-1, 1.5, Number.NaN, 2 ** 53]) {
      expect(() => count(invalid)).toThrowError(invalidCount)
    }
  })

  it.each(Object.entries({ ...boundedPairCounts, logBinomialCoefficient }))('%s validates both counts', (_, count) => {
    for (const invalid of [-1, 1.5, Number.NaN, 2 ** 53]) {
      expect(() => count(invalid, 0)).toThrowError(invalidCount)
      expect(() => count(0, invalid)).toThrowError(invalidCount)
    }
  })

  it.each(Object.entries(boundedSingleCounts))('%s rejects a count above the exact limit', (_, count) => {
    expect(() => count(COMBINATORICS_MAX_COUNT + 1)).toThrowError(countTooLarge)
  })

  it.each(Object.entries(boundedPairCounts))('%s rejects n above the exact limit', (_, count) => {
    expect(() => count(COMBINATORICS_MAX_COUNT + 1, 1)).toThrowError(countTooLarge)
  })
})
