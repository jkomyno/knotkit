import type { SeedScheduleIdentity } from './internal/compatibility'
import { bindScalarHash } from './internal/hash'
import { MINHASH_SEED_DOMAIN, createMinHash, resolveMinHashOptions } from './internal/minhash'
import { deriveSplitMix64Seeds } from './internal/seed-schedule'

/** Construction options shared by the four scalar-specialized MinHash factories. */
export interface MinHashOptions {
  /** Ordered coordinate count. Defaults to `128`; accepts powers of two from 16 through 4096. */
  readonly signatureSize?: number
  /** Unsigned base seed for the domain-separated SplitMix64 coordinate schedule. Defaults to `0n`. */
  readonly seed?: bigint
}

/** Read-only configuration and similarity-sampling metadata shared by every scalar variant. */
export interface MinHashMetadata {
  readonly kind: 'minhash'
  readonly scalarKind: 'string' | 'bytes' | 'uint32' | 'uint64'
  /** Number of ordered 64-bit coordinate minima. */
  readonly signatureSize: number
  /** Bytes occupied by paired low/high coordinate words, excluding object and hash-instance overhead. */
  readonly stateByteLength: number
  /** Worst-case standard error of the Jaccard estimate, `1 / (2 * sqrt(signatureSize))`. */
  readonly maximumStandardError: number
  /** XXH64 base seed that participates in comparison and merge compatibility. */
  readonly seed: bigint
  /** Prefix-stable coordinate-seed schedule that participates in comparison and merge compatibility. */
  readonly seedSchedule: SeedScheduleIdentity
}

interface MinHashOperations<Value, Sketch> {
  /**
   * Return a fresh copy of the signature in O(signatureSize).
   *
   * The array holds two Uint32 words per coordinate, low word first, in the
   * same order as the serialized signature. Every word is `0xffff_ffff` when
   * the sketch is empty. Mutating the copy leaves the sketch unchanged.
   */
  readonly snapshot: () => Uint32Array
  /**
   * Add one value to the set summary. Repeated values are idempotent. O(signatureSize).
   *
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid scalar value.
   */
  update: (value: Value) => void
  /**
   * Estimate Jaccard similarity as the fraction of equal ordered coordinates. O(signatureSize).
   *
   * Two empty signatures compare as `1`; exactly one empty signature compares as `0`.
   * Otherwise, under the model assumption that domain-separated seeded XXH64
   * coordinates behave as independent min-wise hashes, the estimate has standard
   * error `sqrt(J * (1 - J) / signatureSize)` and worst-case error metadata in
   * {@link MinHashMetadata.maximumStandardError}.
   *
   * @see [Min-wise independent permutations](https://www.cs.princeton.edu/courses/archive/spring05/cos598E/bib/broder98minwise.pdf)
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, or `INCOMPATIBLE_SKETCH` for a non-comparable signature.
   */
  similarity: (other: Sketch) => number
  /**
   * Summarize the set union by taking each compatible coordinate minimum. O(signatureSize).
   *
   * Self-merge is idempotent and the source is never mutated.
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, or `INCOMPATIBLE_SKETCH`.
   */
  merge: (other: Sketch) => void
  /**
   * Return a new signature containing an ordered coordinate prefix. O(targetSignatureSize).
   *
   * The target must be a supported power of two no larger than the current size.
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsupported target.
   */
  reduce: (targetSignatureSize: number) => Sketch
}

/** A MinHash signature specialized for strings. */
export interface StringMinHash extends MinHashMetadata, MinHashOperations<string, StringMinHash> {
  readonly scalarKind: 'string'
}

/** A MinHash signature specialized for byte arrays. */
export interface BytesMinHash extends MinHashMetadata, MinHashOperations<Uint8Array, BytesMinHash> {
  readonly scalarKind: 'bytes'
}

/** A MinHash signature specialized for unsigned 32-bit numbers. */
export interface Uint32MinHash extends MinHashMetadata, MinHashOperations<number, Uint32MinHash> {
  readonly scalarKind: 'uint32'
}

/** A MinHash signature specialized for exact unsigned 64-bit bigints. */
export interface Uint64MinHash extends MinHashMetadata, MinHashOperations<bigint, Uint64MinHash> {
  readonly scalarKind: 'uint64'
}

/**
 * Create a string-specialized MinHash signature.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function stringMinHash(options: MinHashOptions = {}): StringMinHash {
  const resolved = resolveMinHashOptions(options)
  const baseHash = bindScalarHash('string', resolved.seed)
  const coordinateHashes = deriveSplitMix64Seeds(resolved.seed, MINHASH_SEED_DOMAIN, resolved.signatureSize).map(
    (seed) => bindScalarHash('string', seed),
  )
  return createMinHash(baseHash, coordinateHashes)
}

/**
 * Create a byte-array-specialized MinHash signature.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function bytesMinHash(options: MinHashOptions = {}): BytesMinHash {
  const resolved = resolveMinHashOptions(options)
  const baseHash = bindScalarHash('bytes', resolved.seed)
  const coordinateHashes = deriveSplitMix64Seeds(resolved.seed, MINHASH_SEED_DOMAIN, resolved.signatureSize).map(
    (seed) => bindScalarHash('bytes', seed),
  )
  return createMinHash(baseHash, coordinateHashes)
}

/**
 * Create an unsigned-32-specialized MinHash signature.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint32MinHash(options: MinHashOptions = {}): Uint32MinHash {
  const resolved = resolveMinHashOptions(options)
  const baseHash = bindScalarHash('uint32', resolved.seed)
  const coordinateHashes = deriveSplitMix64Seeds(resolved.seed, MINHASH_SEED_DOMAIN, resolved.signatureSize).map(
    (seed) => bindScalarHash('uint32', seed),
  )
  return createMinHash(baseHash, coordinateHashes)
}

/**
 * Create an unsigned-64-specialized MinHash signature.
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or
 * `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint64MinHash(options: MinHashOptions = {}): Uint64MinHash {
  const resolved = resolveMinHashOptions(options)
  const baseHash = bindScalarHash('uint64', resolved.seed)
  const coordinateHashes = deriveSplitMix64Seeds(resolved.seed, MINHASH_SEED_DOMAIN, resolved.signatureSize).map(
    (seed) => bindScalarHash('uint64', seed),
  )
  return createMinHash(baseHash, coordinateHashes)
}
