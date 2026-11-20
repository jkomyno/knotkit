import { xxh64 } from './xxh64'
import type { HashIdentity } from './internal/scalar-hash'

export type HashKind = 'xxh64'
export type AnyScalarHash = ReturnType<typeof xxh64>
export type AnyHashIdentity = HashIdentity<HashKind, bigint>

/** Restore the current factory matching a parsed hash identity. */
export function hashFromIdentity(identity: AnyHashIdentity): AnyScalarHash {
  switch (identity.kind) {
    case 'xxh64':
      return xxh64(identity.seed)
  }
}
