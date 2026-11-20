import { HashParseError } from '@knotkit/hash'
import type { AnyHashIdentity } from '@knotkit/hash'
import { deserializeHashIdentity } from '@knotkit/hash/wire'
import * as z from 'zod/mini'
import { SINGLE_SEED_SCHEDULE, SPLITMIX64_SEED_SCHEDULE } from '../internal/compatibility'
import type { SeedScheduleIdentity } from '../internal/compatibility'
import { UINT64_DECIMAL_MAX_LENGTH } from '../internal/validation'
import { SCALAR_SKETCH_WIRE_VERSION } from '../version'
import { parseAs } from './schemas'

export interface EnvelopeProvenanceInput {
  readonly wireVersion: unknown
  readonly producerVersion: unknown
  readonly hashIdentity: unknown
  readonly seedSchedule: unknown
}

export interface EnvelopeProvenance {
  readonly producerVersion: string
  readonly hashIdentity: AnyHashIdentity
  readonly seedSchedule: SeedScheduleIdentity
}

function provenanceSchemasOf() {
  return {
    wireVersion: z.literal(SCALAR_SKETCH_WIRE_VERSION),
    producerVersion: z.string(),
    oversizedHashSeed: z.object({ seed: z.string().check(z.minLength(UINT64_DECIMAL_MAX_LENGTH + 1)) }),
    seedSchedule: z.strictObject({ kind: z.enum(['single', 'splitmix64']), version: z.literal(1) }),
  }
}

let provenanceSchemas: ReturnType<typeof provenanceSchemasOf> | undefined

/**
 * Validate the format version and identity fields of a persisted envelope.
 *
 * Producer SemVer is diagnostic provenance, so any string is accepted. Hash
 * identity validation deliberately remains owned by `@knotkit/hash`.
 *
 * @throws {ScalarSketchParseError} With `UNSUPPORTED_WIRE_VERSION`,
 * `UNSUPPORTED_PRODUCER_VERSION`, or `UNSUPPORTED_SCHEDULE` for a format
 * version this package does not read or malformed provenance. `HashParseError`
 * from `@knotkit/hash` surfaces unchanged for an invalid hash identity.
 */
export function requireEnvelopeProvenance(input: EnvelopeProvenanceInput): EnvelopeProvenance {
  const schemas = (provenanceSchemas ??= provenanceSchemasOf())
  parseAs(
    schemas.wireVersion,
    input.wireVersion,
    'UNSUPPORTED_WIRE_VERSION',
    'Scalar-sketch envelope has an unsupported wire version',
  )
  const producerVersion = parseAs(
    schemas.producerVersion,
    input.producerVersion,
    'UNSUPPORTED_PRODUCER_VERSION',
    'Scalar-sketch envelope producer package version',
  )
  if (schemas.oversizedHashSeed.safeParse(input.hashIdentity).success) {
    throw new HashParseError('INVALID_SEED', 'Hash identity seed is outside the unsigned 64-bit domain')
  }
  const hashIdentity = deserializeHashIdentity(input.hashIdentity)
  const seedSchedule = parseAs(
    schemas.seedSchedule,
    input.seedSchedule,
    'UNSUPPORTED_SCHEDULE',
    'Seed schedule identity is unsupported',
  )
  return {
    producerVersion,
    hashIdentity,
    seedSchedule: seedSchedule.kind === 'single' ? SINGLE_SEED_SCHEDULE : SPLITMIX64_SEED_SCHEDULE,
  }
}
