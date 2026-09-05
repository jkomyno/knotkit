import { createHyperLogLog, resolveHyperLogLogOptions } from './internal/hyperloglog'
import { bindScalarHash } from './internal/hash'

/** Construction options shared by the four scalar-specialized HyperLogLog factories. */
export interface HyperLogLogOptions {
  /** Register precision from 4 through 18. Defaults to 14. */
  readonly precision?: number
  /** Unsigned XXH64 seed. Defaults to `0n`. */
  readonly seed?: bigint
}

/** Read-only configuration and accuracy metadata shared by every scalar variant. */
export interface HyperLogLogMetadata {
  readonly kind: 'hyperloglog'
  readonly scalarKind: 'string' | 'bytes' | 'uint32' | 'uint64'
  /** Effective register precision. The register count is `2 ** precision`. */
  readonly precision: number
  /** Number of one-byte maximum-rank registers. */
  readonly registerCount: number
  /** Bytes occupied by the mutable register state, excluding object overhead. */
  readonly stateByteLength: number
  /** The cardinality estimator applied by {@link estimate}. */
  readonly estimator: 'ertl-improved-raw'
  /** Approximate one-standard-deviation relative error, `1.04 / sqrt(registerCount)`. */
  readonly relativeStandardError: number
  /** XXH64 seed that participates in merge compatibility. */
  readonly seed: bigint
  /**
   * Estimate the number of distinct updates. O(registerCount) after an update
   * or merge that changes a register, O(1) for repeated or no-op reads; does
   * not change the sketch's registers.
   *
   * Uses Otmar Ertl's improved raw estimator without empirical lookup tables. The
   * estimator is monotone, returns exactly zero for an empty sketch, and remains
   * a floating-point query result rather than persisted state. The statistical
   * error is described by {@link relativeStandardError}; it is not a hard bound.
   *
   * @see [New cardinality estimation algorithms for HyperLogLog sketches](https://oertl.github.io/hyperloglog-sketch-estimation-paper/paper/paper.pdf)
   */
  estimate: () => number
}

/** A HyperLogLog specialized for strings. */
export interface StringHyperLogLog extends HyperLogLogMetadata {
  readonly scalarKind: 'string'
  /**
   * Add one string to the distinct-count sketch. O(length); mutates the sketch.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid string.
   */
  update: (value: string) => void
  /**
   * Merge a compatible sketch by register maximum. O(registerCount); mutates only this sketch.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, or `INCOMPATIBLE_SKETCH`.
   */
  merge: (other: StringHyperLogLog) => void
  /**
   * Return an exact reconstructed copy at a precision no larger than this one. O(registerCount).
   * Top digest bits remain the index; discarded index bits become the target rank prefix.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsupported target.
   */
  reduce: (targetPrecision: number) => StringHyperLogLog
}

/** A HyperLogLog specialized for byte arrays. */
export interface BytesHyperLogLog extends HyperLogLogMetadata {
  readonly scalarKind: 'bytes'
  /**
   * Add one byte array to the distinct-count sketch. O(length); mutates the sketch.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid byte array.
   */
  update: (value: Uint8Array) => void
  /**
   * Merge a compatible sketch by register maximum. O(registerCount); mutates only this sketch.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, or `INCOMPATIBLE_SKETCH`.
   */
  merge: (other: BytesHyperLogLog) => void
  /**
   * Return an exact reconstructed copy at a precision no larger than this one. O(registerCount).
   * Top digest bits remain the index; discarded index bits become the target rank prefix.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsupported target.
   */
  reduce: (targetPrecision: number) => BytesHyperLogLog
}

/** A HyperLogLog specialized for unsigned 32-bit numbers. */
export interface Uint32HyperLogLog extends HyperLogLogMetadata {
  readonly scalarKind: 'uint32'
  /**
   * Add one unsigned 32-bit number to the distinct-count sketch. O(1); mutates the sketch.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` when the value is outside the unsigned 32-bit domain.
   */
  update: (value: number) => void
  /**
   * Merge a compatible sketch by register maximum. O(registerCount); mutates only this sketch.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, or `INCOMPATIBLE_SKETCH`.
   */
  merge: (other: Uint32HyperLogLog) => void
  /**
   * Return an exact reconstructed copy at a precision no larger than this one. O(registerCount).
   * Top digest bits remain the index; discarded index bits become the target rank prefix.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsupported target.
   */
  reduce: (targetPrecision: number) => Uint32HyperLogLog
}

/** A HyperLogLog specialized for exact unsigned 64-bit bigints. */
export interface Uint64HyperLogLog extends HyperLogLogMetadata {
  readonly scalarKind: 'uint64'
  /**
   * Add one unsigned 64-bit bigint to the distinct-count sketch. O(1); mutates the sketch.
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` when the value is outside the unsigned 64-bit domain.
   */
  update: (value: bigint) => void
  /**
   * Merge a compatible sketch by register maximum. O(registerCount); mutates only this sketch.
   *
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, or `INCOMPATIBLE_SKETCH`.
   */
  merge: (other: Uint64HyperLogLog) => void
  /**
   * Return an exact reconstructed copy at a precision no larger than this one. O(registerCount).
   * Top digest bits remain the index; discarded index bits become the target rank prefix.
   *
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsupported target.
   */
  reduce: (targetPrecision: number) => Uint64HyperLogLog
}

/**
 * Create a string-specialized HyperLogLog.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PRECISION` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function stringHyperLogLog(options: HyperLogLogOptions = {}): StringHyperLogLog {
  const resolved = resolveHyperLogLogOptions(options)
  return createHyperLogLog(bindScalarHash('string', resolved.seed), resolved.precision)
}

/**
 * Create a byte-array-specialized HyperLogLog.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PRECISION` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function bytesHyperLogLog(options: HyperLogLogOptions = {}): BytesHyperLogLog {
  const resolved = resolveHyperLogLogOptions(options)
  return createHyperLogLog(bindScalarHash('bytes', resolved.seed), resolved.precision)
}

/**
 * Create an unsigned-32-specialized HyperLogLog.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PRECISION` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint32HyperLogLog(options: HyperLogLogOptions = {}): Uint32HyperLogLog {
  const resolved = resolveHyperLogLogOptions(options)
  return createHyperLogLog(bindScalarHash('uint32', resolved.seed), resolved.precision)
}

/**
 * Create an unsigned-64-specialized HyperLogLog.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PRECISION` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint64HyperLogLog(options: HyperLogLogOptions = {}): Uint64HyperLogLog {
  const resolved = resolveHyperLogLogOptions(options)
  return createHyperLogLog(bindScalarHash('uint64', resolved.seed), resolved.precision)
}
