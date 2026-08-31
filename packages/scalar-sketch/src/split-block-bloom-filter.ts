import { createSplitBlockBloomFilter, resolveSplitBlockBloomFilterOptions } from './internal/split-block-bloom-filter'
import { bindScalarHash } from './internal/hash'

/** Construction options shared by the four scalar-specialized Bloom factories. */
export interface SplitBlockBloomFilterOptions {
  /** Expected number of updates used to size the initial filter. */
  readonly expectedEntries: number
  /** Model target at `expectedEntries`. Defaults to `0.01`. */
  readonly targetFalsePositiveProbability?: number
  /** Unsigned XXH64 seed. Defaults to `0n`. */
  readonly seed?: bigint
}

/** Read-only configuration and live accuracy metadata shared by every scalar variant. */
export interface SplitBlockBloomFilterMetadata {
  readonly kind: 'split-block-bloom-filter'
  readonly scalarKind: 'string' | 'bytes' | 'uint32' | 'uint64'
  /** Effective number of 256-bit blocks. Always a power of two. */
  readonly blockCount: number
  /** Bytes occupied by the mutable bit state, excluding object overhead. */
  readonly stateByteLength: number
  /** Number of accepted update attempts, including repeated values. */
  readonly updateCount: bigint
  /**
   * Current split-block Bloom model estimate.
   *
   * The model averages each block's eight-lane false-positive probability over
   * its binomially distributed load. Counting attempts instead of distinct
   * inputs makes the reported value conservative when callers repeat updates.
   * The model assumes uniform XXH64 block selection and independent lanes.
   */
  readonly estimatedFalsePositiveProbability: number
  /** XXH64 seed that participates in merge compatibility. */
  readonly seed: bigint
}

/** A split-block Bloom filter specialized for strings. */
export interface StringSplitBlockBloomFilter extends SplitBlockBloomFilterMetadata {
  readonly scalarKind: 'string'
  /**
   * Add one string. O(length); mutates the filter.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid string.
   * @throws {ScalarSketchInvalidInputError} With `CAPACITY_EXCEEDED` when the update count is full.
   */
  update: (value: string) => void
  /**
   * Return `false` for a definite miss and `true` for a possible member. O(length).
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid string.
   */
  mightContain: (value: string) => boolean
  /**
   * Union a compatible filter into this filter. O(blockCount); mutates only this filter.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, `INCOMPATIBLE_SKETCH`, or `CAPACITY_EXCEEDED`.
   */
  merge: (other: StringSplitBlockBloomFilter) => void
  /**
   * Return a new filter folded to a power-of-two block count no larger than this one.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsound target.
   */
  reduce: (targetBlockCount: number) => StringSplitBlockBloomFilter
}

/** A split-block Bloom filter specialized for byte arrays. */
export interface BytesSplitBlockBloomFilter extends SplitBlockBloomFilterMetadata {
  readonly scalarKind: 'bytes'
  /**
   * Add one byte array. O(length); mutates the filter.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid byte array.
   * @throws {ScalarSketchInvalidInputError} With `CAPACITY_EXCEEDED` when the update count is full.
   */
  update: (value: Uint8Array) => void
  /**
   * Return `false` for a definite miss and `true` for a possible member. O(length).
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid byte array.
   */
  mightContain: (value: Uint8Array) => boolean
  /**
   * Union a compatible filter into this filter. O(blockCount); mutates only this filter.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, `INCOMPATIBLE_SKETCH`, or `CAPACITY_EXCEEDED`.
   */
  merge: (other: BytesSplitBlockBloomFilter) => void
  /**
   * Return a new filter folded to a power-of-two block count no larger than this one.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsound target.
   */
  reduce: (targetBlockCount: number) => BytesSplitBlockBloomFilter
}

/** A split-block Bloom filter specialized for unsigned 32-bit numbers. */
export interface Uint32SplitBlockBloomFilter extends SplitBlockBloomFilterMetadata {
  readonly scalarKind: 'uint32'
  /**
   * Add one unsigned 32-bit number. O(1); mutates the filter.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` when the value is outside the unsigned 32-bit domain.
   * @throws {ScalarSketchInvalidInputError} With `CAPACITY_EXCEEDED` when the update count is full.
   */
  update: (value: number) => void
  /**
   * Return `false` for a definite miss and `true` for a possible member. O(1).
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` when the value is outside the unsigned 32-bit domain.
   */
  mightContain: (value: number) => boolean
  /**
   * Union a compatible filter into this filter. O(blockCount); mutates only this filter.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, `INCOMPATIBLE_SKETCH`, or `CAPACITY_EXCEEDED`.
   */
  merge: (other: Uint32SplitBlockBloomFilter) => void
  /**
   * Return a new filter folded to a power-of-two block count no larger than this one.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsound target.
   */
  reduce: (targetBlockCount: number) => Uint32SplitBlockBloomFilter
}

/** A split-block Bloom filter specialized for exact unsigned 64-bit bigints. */
export interface Uint64SplitBlockBloomFilter extends SplitBlockBloomFilterMetadata {
  readonly scalarKind: 'uint64'
  /**
   * Add one unsigned 64-bit bigint. O(1); mutates the filter.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` when the value is outside the unsigned 64-bit domain.
   * @throws {ScalarSketchInvalidInputError} With `CAPACITY_EXCEEDED` when the update count is full.
   */
  update: (value: bigint) => void
  /**
   * Return `false` for a definite miss and `true` for a possible member. O(1).
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` when the value is outside the unsigned 64-bit domain.
   */
  mightContain: (value: bigint) => boolean
  /**
   * Union a compatible filter into this filter. O(blockCount); mutates only this filter.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, `INCOMPATIBLE_SKETCH`, or `CAPACITY_EXCEEDED`.
   */
  merge: (other: Uint64SplitBlockBloomFilter) => void
  /**
   * Return a new filter folded to a power-of-two block count no larger than this one.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsound target.
   */
  reduce: (targetBlockCount: number) => Uint64SplitBlockBloomFilter
}

/**
 * Create a string-specialized Parquet-algorithm split-block Bloom filter.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_DIMENSION`,
 * `INVALID_PROBABILITY`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function stringSplitBlockBloomFilter(options: SplitBlockBloomFilterOptions): StringSplitBlockBloomFilter {
  const resolved = resolveSplitBlockBloomFilterOptions(options)
  return createSplitBlockBloomFilter(bindScalarHash('string', resolved.seed), resolved.blockCount)
}

/**
 * Create a byte-array-specialized Parquet-algorithm split-block Bloom filter.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_DIMENSION`,
 * `INVALID_PROBABILITY`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function bytesSplitBlockBloomFilter(options: SplitBlockBloomFilterOptions): BytesSplitBlockBloomFilter {
  const resolved = resolveSplitBlockBloomFilterOptions(options)
  return createSplitBlockBloomFilter(bindScalarHash('bytes', resolved.seed), resolved.blockCount)
}

/**
 * Create an unsigned-32-specialized Parquet-algorithm split-block Bloom filter.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_DIMENSION`,
 * `INVALID_PROBABILITY`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint32SplitBlockBloomFilter(options: SplitBlockBloomFilterOptions): Uint32SplitBlockBloomFilter {
  const resolved = resolveSplitBlockBloomFilterOptions(options)
  return createSplitBlockBloomFilter(bindScalarHash('uint32', resolved.seed), resolved.blockCount)
}

/**
 * Create an unsigned-64-specialized Parquet-algorithm split-block Bloom filter.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_DIMENSION`,
 * `INVALID_PROBABILITY`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint64SplitBlockBloomFilter(options: SplitBlockBloomFilterOptions): Uint64SplitBlockBloomFilter {
  const resolved = resolveSplitBlockBloomFilterOptions(options)
  return createSplitBlockBloomFilter(bindScalarHash('uint64', resolved.seed), resolved.blockCount)
}
