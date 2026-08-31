import { HashParseError } from './errors'
import { xxh64 } from './xxh64'
import type { HashIdentity } from './internal/scalar-hash'
import { HASH_PACKAGE_VERSION } from './version'

export type HashKind = 'xxh64'
export type AnyScalarHash = ReturnType<typeof xxh64>
export type AnyHashIdentity = HashIdentity<HashKind, bigint>

/**
 * The JSON form of a hash identity: a parsed value, not JSON text. The seed is
 * an unsigned decimal string because JSON cannot represent a 64-bit integer
 * exactly.
 */
export interface SerializedHashIdentity {
  readonly kind: HashKind
  readonly version: string
  readonly seed: string
}

/**
 * Serialize a hash identity to its canonical JSON form, with the fixed key
 * order `kind`, `version`, `seed`.
 *
 * Returns the parsed value rather than JSON text, so the identity can be
 * embedded in a larger payload; `JSON.stringify` on the result yields the
 * canonical text, because the key order is fixed here.
 */
export function serializeHashIdentity(identity: AnyHashIdentity): SerializedHashIdentity {
  return {
    kind: identity.kind,
    version: identity.version,
    seed: identity.seed.toString(),
  }
}

/**
 * Deserialize a canonical hash identity.
 *
 * @throws {@link HashParseError} with `INVALID_SHAPE`, `UNKNOWN_KIND`,
 * `UNSUPPORTED_VERSION`, or `INVALID_SEED` when the value is not a supported
 * hash identity.
 */
export function deserializeHashIdentity(value: unknown): AnyHashIdentity {
  if (!isRecord(value) || !hasExactKeys(value, ['kind', 'version', 'seed'])) {
    throw new HashParseError('INVALID_SHAPE', 'Hash identity must be an object with exactly three fields')
  }

  if (value.kind !== 'xxh64') {
    throw new HashParseError('UNKNOWN_KIND', 'Hash identity names an unknown algorithm kind')
  }
  if (value.version !== HASH_PACKAGE_VERSION) {
    throw new HashParseError('UNSUPPORTED_VERSION', 'Hash identity has an unsupported package version')
  }
  if (typeof value.seed !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value.seed)) {
    throw new HashParseError('INVALID_SEED', 'Hash identity seed must be a canonical unsigned decimal string')
  }

  const seed = BigInt(value.seed)
  if (seed > (1n << 64n) - 1n) {
    throw new HashParseError('INVALID_SEED', 'Hash identity seed is outside the unsigned 64-bit domain')
  }

  return { kind: value.kind, version: value.version, seed }
}

/** Restore the current factory matching a validated hash identity. */
export function hashFromIdentity(identity: AnyHashIdentity): AnyScalarHash {
  switch (identity.kind) {
    case 'xxh64':
      return xxh64(identity.seed)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value)
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key))
}
