/**
 * The filter layouts this package constructs, in recommendation order. Both are 3-wise Binary Fuse filters (Graf and
 * Lemire, 2022) and differ only in fingerprint width: `binary-fuse-8` stores one byte per slot for a false-positive rate
 * near 2^-8, and `binary-fuse-16` stores two for a rate near 2^-16.
 */
export const STATIC_FILTER_KINDS: readonly ['binary-fuse-8', 'binary-fuse-16'] = Object.freeze([
  'binary-fuse-8',
  'binary-fuse-16',
] as const)

/** A layout of {@link StaticFilter}, the serializable discriminant its `kind` reports. */
export type StaticFilterKind = (typeof STATIC_FILTER_KINDS)[number]

/** Options for {@link StaticFilterFactory}. */
export interface StaticFilterOptions {
  /**
   * Seed for the XXH64 hash of every key and for the first construction attempt, an unsigned 64-bit `bigint`; `0n`
   * when omitted. The same keys and seed build byte-identical filters in every runtime.
   */
  readonly seed?: bigint
}

/**
 * An immutable approximate membership filter over a set of `Uint8Array` keys fixed at construction.
 *
 * Every key the filter was built from answers `true`: there are no false negatives. A key it was not built from
 * answers `true` with probability about `falsePositiveRateEstimate`. The filter holds fingerprints only, never the
 * keys, so it cannot list, count, or delete them; a changed key set builds a new filter.
 */
export interface StaticFilter {
  readonly kind: StaticFilterKind
  /** Number of distinct keys the filter was built from. Repeated keys count once. */
  readonly size: number
  /** Bytes of the fingerprint array: one per slot for `binary-fuse-8`, two for `binary-fuse-16`, 0 when empty. */
  readonly byteLength: number
  /** Bits in one fingerprint. */
  readonly fingerprintBits: 8 | 16
  /** The theoretical false-positive rate, `2^-fingerprintBits`, or `0` for an empty filter. */
  readonly falsePositiveRateEstimate: number
  /**
   * Whether `key` may be one of the keys the filter was built from: always `true` for those keys, and `true` with
   * probability about `falsePositiveRateEstimate` for any other key. Three array reads after one XXH64 hash.
   *
   * @throws {StaticFilterInvalidInputError} With `INVALID_KEY` when `key` is not a `Uint8Array`.
   */
  readonly mightContain: (key: Uint8Array) => boolean
}

/** A factory that builds a {@link StaticFilter} once from a known set of keys. */
export type StaticFilterFactory = (keys: Iterable<Uint8Array>, options?: StaticFilterOptions) => StaticFilter
