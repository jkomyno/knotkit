import type { WireEnvelope, WireSection } from '@knotkit/wire'

/**
 * One artifact a store can address: the inputs of a `@knotkit/wire` envelope,
 * without its magic and without its optional integrity section.
 *
 * The store owns both of those. One store addresses one family, so the magic is
 * a property of the store rather than of each artifact, and the store always
 * writes the integrity section itself so no caller can choose a framing that
 * would address the same content differently. An artifact is opaque beyond
 * this: the store frames and hashes it, and never looks inside a section.
 */
export interface Artifact {
  /** The owning package's payload version, inside the shared envelope version. */
  readonly payloadVersion: number
  /** The owning package's opaque header, up to 65,535 bytes. */
  readonly packageHeader: Uint8Array
  /** The owned opaque sections, at most 65,535 of them. */
  readonly sections: readonly WireSection[]
}

/**
 * The storage a {@link ContentAddressedStore} writes through.
 *
 * Injected rather than bundled, because the tree ships no runtime that reads
 * files: an in-memory `Map`, an S3 client, a `fetch`-backed object store, and a
 * browser cache all satisfy this shape. The backend owns durability, listing,
 * and concurrency; the store owns framing, addressing, and verification.
 *
 * A backend that returns the wrong bytes for a key is not trusted: `get`
 * re-hashes what it reads and refuses to decode a mismatch.
 *
 * The members are `get` and `set`, the vocabulary's settled spellings for a
 * keyed store's read and write. `read` and `write` are reserved for a
 * fixed-width field primitive.
 */
export interface ArtifactBackend {
  /** Whether `address` is present. O(1) expected for a map-backed backend. */
  readonly has: (address: string) => Promise<boolean>
  /**
   * Store `bytes` under `address`, replacing whatever was there.
   *
   * Content addressing makes a rewrite idempotent when the hash is
   * deterministic, so a backend need not be idempotent itself: the store writes
   * an address only when it read nothing back, or read back different bytes
   * that it has already reported as a failure.
   */
  readonly set: (address: string, bytes: Uint8Array) => Promise<void>
  /** Return the bytes stored under `address`, or `undefined` when the address is absent. */
  readonly get: (address: string) => Promise<Uint8Array | undefined>
}

/** A store that names artifacts by the hash of their framing bytes. */
export interface ContentAddressedStore {
  /**
   * Address the artifact would receive, without writing it. O(bytes); pure.
   *
   * @throws {CasInvalidInputError} With `INVALID_ARTIFACT` when the artifact
   * cannot be framed, `INVALID_HASH` when the hash does not return an
   * address-shaped string, or `HASH_FAILURE` when the hash throws.
   */
  readonly addressOf: (artifact: Artifact) => string
  /**
   * Frame the artifact, then store it under its address unless the same bytes
   * are already there. Returns the address. O(bytes).
   *
   * @throws {CasInvalidInputError} As {@link addressOf}, plus `BACKEND_FAILURE`
   * when the backend throws.
   * @throws {CasParseError} With `ADDRESS_COLLISION` when the address is present
   * but holds different bytes, which means the injected hash mapped two
   * artifacts to one address.
   */
  readonly add: (artifact: Artifact) => Promise<string>
  /**
   * Whether `address` holds an artifact. O(1) expected, plus one validation.
   *
   * @throws {CasInvalidInputError} With `INVALID_ADDRESS` when the address is
   * not a safe storage key, or `BACKEND_FAILURE` when the backend throws.
   */
  readonly has: (address: string) => Promise<boolean>
  /**
   * Read and verify the artifact stored under `address`, or `undefined` when the
   * address is absent. O(bytes).
   *
   * The bytes are re-hashed before decoding, so a backend that returned the
   * wrong content, or a hash that stopped being deterministic, fails as
   * `ADDRESS_MISMATCH` rather than as a payload that happens to decode.
   *
   * @throws {CasInvalidInputError} With `INVALID_ADDRESS` when the address is
   * not a safe storage key, or `BACKEND_FAILURE` when the backend throws.
   * @throws {CasParseError} With `ADDRESS_MISMATCH` when the stored bytes do not
   * hash to their address, or with any `@knotkit/wire` failure the envelope
   * raises under this store's magic.
   */
  readonly get: (address: string) => Promise<WireEnvelope | undefined>
}
