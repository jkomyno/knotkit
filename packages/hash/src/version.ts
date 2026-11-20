/**
 * The version of the `xxh64` hash identity. It names the mapping from inputs to digests, so it changes only when
 * that mapping changes, never with a release. A persisted identity therefore stays readable across releases.
 */
export const HASH_IDENTITY_VERSION = '0.1.0'
