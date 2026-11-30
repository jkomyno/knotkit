import { describe, expect, it } from 'bun:test'
import {
  COUNT_MIN_MAX_DEPTH,
  HYPERLOGLOG_MAX_PRECISION,
  HYPERLOGLOG_MIN_PRECISION,
  MINHASH_MAX_SIGNATURE_SIZE,
  MINHASH_MIN_SIGNATURE_SIZE,
  SCALAR_SKETCH_STATE_CAP_BYTES,
  assertCountMinDepth,
  assertHyperLogLogPrecision,
  assertMinHashSignatureSize,
  assertPositiveSafeInteger,
  assertProbability,
  checkedStateByteLength,
} from '../../src/internal/validation'

describe('scalar-sketch validation', () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.1, 0, 1, 1.1])(
    'rejects invalid probability %s',
    (value) => {
      expect(() => assertProbability(value, 'probability')).toThrow(
        expect.objectContaining({ code: 'INVALID_PROBABILITY' }),
      )
    },
  )

  it('accepts a finite probability strictly between zero and one', () => {
    expect(assertProbability(0.01, 'probability')).toBe(0.01)
  })

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.POSITIVE_INFINITY])(
    'rejects unsafe dimension %s',
    (value) => {
      expect(() => assertPositiveSafeInteger(value, 'width')).toThrow(
        expect.objectContaining({ code: 'INVALID_DIMENSION' }),
      )
    },
  )

  it('enforces the HyperLogLog precision bounds', () => {
    expect(assertHyperLogLogPrecision(HYPERLOGLOG_MIN_PRECISION)).toBe(HYPERLOGLOG_MIN_PRECISION)
    expect(assertHyperLogLogPrecision(HYPERLOGLOG_MAX_PRECISION)).toBe(HYPERLOGLOG_MAX_PRECISION)
    expect(() => assertHyperLogLogPrecision(HYPERLOGLOG_MIN_PRECISION - 1)).toThrow(
      expect.objectContaining({ code: 'INVALID_PRECISION' }),
    )
    expect(() => assertHyperLogLogPrecision(HYPERLOGLOG_MAX_PRECISION + 1)).toThrow(
      expect.objectContaining({ code: 'INVALID_PRECISION' }),
    )
    expect(() => assertHyperLogLogPrecision(4.5)).toThrow(expect.objectContaining({ code: 'INVALID_PRECISION' }))
  })

  it('enforces the Count-Min depth cap', () => {
    expect(assertCountMinDepth(COUNT_MIN_MAX_DEPTH)).toBe(COUNT_MIN_MAX_DEPTH)
    expect(() => assertCountMinDepth(0)).toThrow(expect.objectContaining({ code: 'INVALID_DIMENSION' }))
    expect(() => assertCountMinDepth(COUNT_MIN_MAX_DEPTH + 1)).toThrow(
      expect.objectContaining({ code: 'INVALID_DIMENSION' }),
    )
  })

  it('requires a bounded power-of-two MinHash signature size', () => {
    expect(assertMinHashSignatureSize(MINHASH_MIN_SIGNATURE_SIZE)).toBe(MINHASH_MIN_SIGNATURE_SIZE)
    expect(assertMinHashSignatureSize(MINHASH_MAX_SIGNATURE_SIZE)).toBe(MINHASH_MAX_SIGNATURE_SIZE)

    for (const value of [MINHASH_MIN_SIGNATURE_SIZE - 1, 24, MINHASH_MAX_SIGNATURE_SIZE + 1]) {
      expect(() => assertMinHashSignatureSize(value)).toThrow(
        expect.objectContaining({ code: 'INVALID_SIGNATURE_SIZE' }),
      )
    }
  })

  it('allows the exact state cap and rejects configurations above it', () => {
    expect(checkedStateByteLength(SCALAR_SKETCH_STATE_CAP_BYTES / 4, 4, 'counters')).toBe(SCALAR_SKETCH_STATE_CAP_BYTES)
    expect(() => checkedStateByteLength(SCALAR_SKETCH_STATE_CAP_BYTES / 4 + 1, 4, 'counters')).toThrow(
      expect.objectContaining({ code: 'STATE_TOO_LARGE' }),
    )
  })
})
