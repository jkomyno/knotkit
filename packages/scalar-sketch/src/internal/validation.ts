import { ScalarSketchInvalidInputError } from '../errors'

export const DEFAULT_HASH_SEED = 0n

export const DEFAULT_SPLIT_BLOCK_FALSE_POSITIVE_RATE = 0.01

export const DEFAULT_HYPERLOGLOG_PRECISION = 14
export const HYPERLOGLOG_MIN_PRECISION = 4
export const HYPERLOGLOG_MAX_PRECISION = 18

export const DEFAULT_COUNT_MIN_EPSILON = 0.001
export const DEFAULT_COUNT_MIN_CONFIDENCE = 0.99
export const COUNT_MIN_MAX_DEPTH = 32

export const DEFAULT_MINHASH_SIGNATURE_SIZE = 128
export const MINHASH_MIN_SIGNATURE_SIZE = 16
export const MINHASH_MAX_SIGNATURE_SIZE = 4096

export const SCALAR_SKETCH_STATE_CAP_BYTES: number = 64 * 1024 * 1024
export const UINT64_DECIMAL_MAX_LENGTH = 20

/** Validate a finite probability in the open interval `(0, 1)`. */
export function assertProbability(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_PROBABILITY',
      `${name} must be a finite number strictly between 0 and 1`,
    )
  }

  return value
}

/** Validate a positive integer that remains exact in JavaScript number arithmetic. */
export function assertPositiveSafeInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ScalarSketchInvalidInputError('INVALID_DIMENSION', `${name} must be a positive safe integer`)
  }

  return value
}

/** Validate the HyperLogLog precision supported by the register layout. */
export function assertHyperLogLogPrecision(value: number): number {
  if (!Number.isInteger(value) || value < HYPERLOGLOG_MIN_PRECISION || value > HYPERLOGLOG_MAX_PRECISION) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_PRECISION',
      `HyperLogLog precision must be an integer from ${HYPERLOGLOG_MIN_PRECISION} through ${HYPERLOGLOG_MAX_PRECISION}`,
    )
  }

  return value
}

/** Validate a positive Count-Min row count within the package cap. */
export function assertCountMinDepth(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > COUNT_MIN_MAX_DEPTH) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_DIMENSION',
      `Count-Min depth must be an integer from 1 through ${COUNT_MIN_MAX_DEPTH}`,
    )
  }

  return value
}

/** Validate a power-of-two MinHash coordinate count within the supported range. */
export function assertMinHashSignatureSize(value: number): number {
  if (
    !Number.isInteger(value) ||
    value < MINHASH_MIN_SIGNATURE_SIZE ||
    value > MINHASH_MAX_SIGNATURE_SIZE ||
    !isPowerOfTwo(value)
  ) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_SIGNATURE_SIZE',
      `MinHash signature size must be a power of two from ${MINHASH_MIN_SIGNATURE_SIZE} through ${MINHASH_MAX_SIGNATURE_SIZE}`,
    )
  }

  return value
}

/**
 * Return a checked package-owned state size.
 *
 * The comparison uses division before multiplication, so an unsafe product
 * cannot wrap or lose precision before the cap is enforced.
 */
export function checkedStateByteLength(elementCount: number, bytesPerElement: number, name: string): number {
  assertPositiveSafeInteger(elementCount, `${name} element count`)
  assertPositiveSafeInteger(bytesPerElement, `${name} bytes per element`)

  if (elementCount > Math.floor(SCALAR_SKETCH_STATE_CAP_BYTES / bytesPerElement)) {
    throw new ScalarSketchInvalidInputError(
      'STATE_TOO_LARGE',
      `${name} would exceed the ${SCALAR_SKETCH_STATE_CAP_BYTES}-byte scalar-sketch state cap`,
    )
  }

  return elementCount * bytesPerElement
}

function isPowerOfTwo(value: number): boolean {
  const exponent = Math.log2(value)

  return Number.isInteger(exponent)
}
