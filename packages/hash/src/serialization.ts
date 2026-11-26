import * as z from 'zod/mini'
import { HashParseError } from './errors'
import type { AnyHashIdentity, HashKind } from './identity'
import { HASH_IDENTITY_VERSION } from './version'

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

const UINT64_MAX = (1n << 64n) - 1n

function identitySchemasOf() {
  return {
    shape: z.strictObject({ kind: z.unknown(), version: z.unknown(), seed: z.unknown() }),
    kind: z.literal('xxh64'),
    version: z.literal(HASH_IDENTITY_VERSION),
    seed: z.pipe(
      z.string().check(z.regex(/^(0|[1-9][0-9]*)$/)),
      z.transform((digits, ctx) => {
        const seed = BigInt(digits)

        if (seed > UINT64_MAX) {
          ctx.issues.push({ code: 'custom', message: 'must be a seed in the unsigned 64-bit domain', input: digits })
          return z.NEVER
        }

        return seed
      }),
    ),
  }
}

let identitySchemas: ReturnType<typeof identitySchemasOf> | undefined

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
  const schemas = (identitySchemas ??= identitySchemasOf())
  const shapeResult = schemas.shape.safeParse(value)

  if (!shapeResult.success) {
    throw new HashParseError(
      'INVALID_SHAPE',
      `Hash identity must be an object with exactly three fields: ${shapeResult.error.message}`,
    )
  }

  const shape = shapeResult.data
  const kindResult = schemas.kind.safeParse(shape.kind)

  if (!kindResult.success) {
    throw new HashParseError(
      'UNKNOWN_KIND',
      `Hash identity names an unknown algorithm kind: ${kindResult.error.message}`,
    )
  }

  const versionResult = schemas.version.safeParse(shape.version)

  if (!versionResult.success) {
    throw new HashParseError(
      'UNSUPPORTED_VERSION',
      `Hash identity has an unsupported identity version: ${versionResult.error.message}`,
    )
  }

  const seedResult = schemas.seed.safeParse(shape.seed)

  if (!seedResult.success) {
    throw new HashParseError(
      'INVALID_SEED',
      `Hash identity seed must be a canonical unsigned 64-bit decimal: ${seedResult.error.message}`,
    )
  }

  return { kind: kindResult.data, version: versionResult.data, seed: seedResult.data }
}
