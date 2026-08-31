import type { SeedScheduleIdentity } from './internal/compatibility'
import { COUNT_MIN_SEED_DOMAIN, createCountMinSketch, resolveCountMinSketchOptions } from './internal/count-min-sketch'
import { bindScalarHash } from './internal/hash'
import { deriveSplitMix64Seeds } from './internal/seed-schedule'

/** Construction options shared by the four scalar-specialized Count-Min factories. */
export interface CountMinSketchOptions {
  /** Requested additive error factor. Defaults to `0.001`. */
  readonly epsilon?: number
  /** Requested model confidence. Defaults to `0.99`. */
  readonly confidence?: number
  /** Unsigned base seed for the domain-separated SplitMix64 row schedule. Defaults to `0n`. */
  readonly seed?: bigint
}

/** Read-only configuration and live frequency metadata shared by every scalar variant. */
export interface CountMinSketchMetadata {
  readonly kind: 'count-min-sketch'
  readonly scalarKind: 'string' | 'bytes' | 'uint32' | 'uint64'
  /** Effective power-of-two column count. */
  readonly width: number
  /** Effective prefix-stable row count, from 1 through 32. */
  readonly depth: number
  /** Model-based additive error factor `e / width`. */
  readonly epsilon: number
  /** Model-based per-query confidence lower bound `1 - exp(-depth)`. */
  readonly confidence: number
  /** Counter width, fixed at 32 bits in v1. */
  readonly counterBits: 32
  /** Accepted sum of update weights, capped at `2^32 - 1`. */
  readonly totalWeight: number
  /** Bytes occupied by row-major counters, excluding object and hash-instance overhead. */
  readonly stateByteLength: number
  /** XXH64 base seed that participates in merge compatibility. */
  readonly seed: bigint
  /** Prefix-stable row-seed schedule that participates in merge compatibility. */
  readonly seedSchedule: SeedScheduleIdentity
}

interface CountMinSketchOperations<Value, Sketch> {
  /**
   * Add a non-negative unsigned 32-bit weight. Weight zero is a hash-free no-op.
   *
   * All destination counters and the accepted total are checked before mutation.
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid scalar value.
   * @throws {ScalarSketchInvalidInputError} With `INVALID_WEIGHT`,
   * `CAPACITY_EXCEEDED`, or `COUNTER_OVERFLOW`.
   */
  update: (value: Value, weight?: number) => void
  /**
   * Return the minimum counter selected across all rows. Does not mutate the sketch.
   *
   * For accepted non-negative streams the result never underestimates the exact
   * frequency. The `epsilon` and `confidence` metadata are the classical model
   * bounds, assuming the domain-separated seeded XXH64 rows behave independently.
   * @see [An improved data stream summary: the Count-Min sketch](https://dimacs.rutgers.edu/~graham/pubs/papers/cm-full.pdf)
   * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid scalar value.
   */
  estimate: (value: Value) => number
  /**
   * Add every counter and total from a compatible sketch into this sketch.
   *
   * Self-merge uses the same additive semantics. Every overflow is rejected before mutation.
   * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
   * `WRONG_FAMILY`, `INCOMPATIBLE_SKETCH`, `CAPACITY_EXCEEDED`, or `COUNTER_OVERFLOW`.
   */
  merge: (other: Sketch) => void
  /**
   * Return a new sketch with congruent columns summed and a deterministic row prefix retained.
   *
   * The target width must divide the current width and both dimensions may only decrease.
   * @throws {ScalarSketchInvalidInputError} With `INVALID_REDUCTION` for an unsound target.
   */
  reduce: (targetWidth: number, targetDepth: number) => Sketch
}

/** A Count-Min sketch specialized for strings. */
export interface StringCountMinSketch
  extends CountMinSketchMetadata, CountMinSketchOperations<string, StringCountMinSketch> {
  readonly scalarKind: 'string'
}

/** A Count-Min sketch specialized for byte arrays. */
export interface BytesCountMinSketch
  extends CountMinSketchMetadata, CountMinSketchOperations<Uint8Array, BytesCountMinSketch> {
  readonly scalarKind: 'bytes'
}

/** A Count-Min sketch specialized for unsigned 32-bit numbers. */
export interface Uint32CountMinSketch
  extends CountMinSketchMetadata, CountMinSketchOperations<number, Uint32CountMinSketch> {
  readonly scalarKind: 'uint32'
}

/** A Count-Min sketch specialized for exact unsigned 64-bit bigints. */
export interface Uint64CountMinSketch
  extends CountMinSketchMetadata, CountMinSketchOperations<bigint, Uint64CountMinSketch> {
  readonly scalarKind: 'uint64'
}

/**
 * Create a string-specialized Count-Min sketch.
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PROBABILITY`,
 * `INVALID_DIMENSION`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function stringCountMinSketch(options: CountMinSketchOptions = {}): StringCountMinSketch {
  const resolved = resolveCountMinSketchOptions(options)
  const baseHash = bindScalarHash('string', resolved.seed)
  const rowHashes = deriveSplitMix64Seeds(resolved.seed, COUNT_MIN_SEED_DOMAIN, resolved.depth).map((seed) =>
    bindScalarHash('string', seed),
  )
  return createCountMinSketch(baseHash, rowHashes, resolved.width)
}

/**
 * Create a byte-array-specialized Count-Min sketch.
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PROBABILITY`,
 * `INVALID_DIMENSION`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function bytesCountMinSketch(options: CountMinSketchOptions = {}): BytesCountMinSketch {
  const resolved = resolveCountMinSketchOptions(options)
  const baseHash = bindScalarHash('bytes', resolved.seed)
  const rowHashes = deriveSplitMix64Seeds(resolved.seed, COUNT_MIN_SEED_DOMAIN, resolved.depth).map((seed) =>
    bindScalarHash('bytes', seed),
  )
  return createCountMinSketch(baseHash, rowHashes, resolved.width)
}

/**
 * Create an unsigned-32-specialized Count-Min sketch.
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PROBABILITY`,
 * `INVALID_DIMENSION`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint32CountMinSketch(options: CountMinSketchOptions = {}): Uint32CountMinSketch {
  const resolved = resolveCountMinSketchOptions(options)
  const baseHash = bindScalarHash('uint32', resolved.seed)
  const rowHashes = deriveSplitMix64Seeds(resolved.seed, COUNT_MIN_SEED_DOMAIN, resolved.depth).map((seed) =>
    bindScalarHash('uint32', seed),
  )
  return createCountMinSketch(baseHash, rowHashes, resolved.width)
}

/**
 * Create an unsigned-64-specialized Count-Min sketch.
 * @throws {ScalarSketchInvalidInputError} With `INVALID_PROBABILITY`,
 * `INVALID_DIMENSION`, or `STATE_TOO_LARGE` for invalid options.
 * @throws {HashInvalidInputError} From `@knotkit/hash` for an invalid seed.
 */
export function uint64CountMinSketch(options: CountMinSketchOptions = {}): Uint64CountMinSketch {
  const resolved = resolveCountMinSketchOptions(options)
  const baseHash = bindScalarHash('uint64', resolved.seed)
  const rowHashes = deriveSplitMix64Seeds(resolved.seed, COUNT_MIN_SEED_DOMAIN, resolved.depth).map((seed) =>
    bindScalarHash('uint64', seed),
  )
  return createCountMinSketch(baseHash, rowHashes, resolved.width)
}
