import { HASH_PACKAGE_VERSION, HashParseError, deserializeHashIdentity } from '@knotkit/hash'
import type { AnyHashIdentity } from '@knotkit/hash'
import { ScalarSketchInvalidInputError, ScalarSketchParseError } from '../errors'
import { SCALAR_SKETCH_PACKAGE_VERSION, SCALAR_SKETCH_WIRE_VERSION } from '../version'
import { UINT64_DECIMAL_MAX_LENGTH } from './validation'

export const SKETCH_KINDS = ['split-block-bloom-filter', 'hyperloglog', 'count-min-sketch', 'minhash'] as const

export type SketchKind = (typeof SKETCH_KINDS)[number]

export const SCALAR_KINDS = ['string', 'bytes', 'uint32', 'uint64'] as const

export type ScalarKind = (typeof SCALAR_KINDS)[number]

export type SeedScheduleIdentity =
  | { readonly kind: 'single'; readonly version: 1 }
  | { readonly kind: 'splitmix64'; readonly version: 1 }

export const SINGLE_SEED_SCHEDULE: SeedScheduleIdentity = Object.freeze({ kind: 'single', version: 1 })

export const SPLITMIX64_SEED_SCHEDULE: SeedScheduleIdentity = Object.freeze({ kind: 'splitmix64', version: 1 })

export interface SplitBlockBloomCompatibilityConfig {
  readonly blockCount: number
}

export interface HyperLogLogCompatibilityConfig {
  readonly precision: number
  readonly indexBits: 'high'
  readonly rankBits: 'remaining'
}

export interface CountMinCompatibilityConfig {
  readonly width: number
  readonly depth: number
  readonly counterBits: 32
}

export interface MinHashCompatibilityConfig {
  readonly signatureSize: number
}

export interface SketchCompatibilityConfigByKind {
  readonly 'split-block-bloom-filter': SplitBlockBloomCompatibilityConfig
  readonly hyperloglog: HyperLogLogCompatibilityConfig
  readonly 'count-min-sketch': CountMinCompatibilityConfig
  readonly minhash: MinHashCompatibilityConfig
}

export type SketchCompatibilityIdentity<Kind extends SketchKind = SketchKind> = {
  readonly [Family in Kind]: {
    readonly kind: Family
    readonly scalarKind: ScalarKind
    readonly hash: AnyHashIdentity
    readonly seedSchedule: SeedScheduleIdentity
    readonly config: SketchCompatibilityConfigByKind[Family]
  }
}[Kind]

/**
 * Require two sketches to have identical semantic compatibility fields.
 *
 * @throws {ScalarSketchInvalidInputError} With code `INCOMPATIBLE_SKETCH`
 * when any family, scalar, hash, schedule, or effective configuration field differs.
 */
export function assertSketchesCompatible(left: SketchCompatibilityIdentity, right: SketchCompatibilityIdentity): void {
  const mismatch = findCompatibilityMismatch(left, right)

  if (mismatch !== undefined) {
    throw new ScalarSketchInvalidInputError('INCOMPATIBLE_SKETCH', `Scalar sketches have incompatible ${mismatch}`)
  }
}

function findCompatibilityMismatch(
  left: SketchCompatibilityIdentity,
  right: SketchCompatibilityIdentity,
): string | undefined {
  if (left.kind !== right.kind) {
    return 'families'
  }
  if (left.scalarKind !== right.scalarKind) {
    return 'scalar kinds'
  }
  if (
    left.hash.kind !== right.hash.kind ||
    left.hash.version !== right.hash.version ||
    left.hash.seed !== right.hash.seed
  ) {
    return 'hash identities'
  }
  if (left.seedSchedule.kind !== right.seedSchedule.kind || left.seedSchedule.version !== right.seedSchedule.version) {
    return 'seed schedules'
  }
  if (!sameEffectiveConfiguration(left.config, right.config)) {
    return 'effective configurations'
  }

  return undefined
}

function sameEffectiveConfiguration(left: object, right: object): boolean {
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)

  if (leftKeys.length !== rightKeys.length) {
    return false
  }

  const leftValues = left as Record<string, unknown>
  const rightValues = right as Record<string, unknown>

  return leftKeys.every((key) => Object.hasOwn(right, key) && Object.is(leftValues[key], rightValues[key]))
}

export interface SupportedVersionTransitionRow {
  readonly wireVersion: typeof SCALAR_SKETCH_WIRE_VERSION
  readonly producerVersion: typeof SCALAR_SKETCH_PACKAGE_VERSION
  readonly hashKind: 'xxh64'
  readonly hashVersion: typeof HASH_PACKAGE_VERSION
  readonly seedSchedule: SeedScheduleIdentity
}

/**
 * Reviewed version combinations admitted by the initial persistence contract.
 * A release must add transition rows and immutable restore vectors before it
 * admits a producer package version beyond the frozen v1 `0.1.0` producer.
 */
export const SUPPORTED_VERSION_TRANSITIONS: readonly SupportedVersionTransitionRow[] = Object.freeze([
  Object.freeze({
    wireVersion: SCALAR_SKETCH_WIRE_VERSION,
    producerVersion: SCALAR_SKETCH_PACKAGE_VERSION,
    hashKind: 'xxh64',
    hashVersion: HASH_PACKAGE_VERSION,
    seedSchedule: SINGLE_SEED_SCHEDULE,
  }),
  Object.freeze({
    wireVersion: SCALAR_SKETCH_WIRE_VERSION,
    producerVersion: SCALAR_SKETCH_PACKAGE_VERSION,
    hashKind: 'xxh64',
    hashVersion: HASH_PACKAGE_VERSION,
    seedSchedule: SPLITMIX64_SEED_SCHEDULE,
  }),
])

export interface VersionTransitionInput {
  readonly wireVersion: unknown
  readonly producerVersion: unknown
  readonly hashIdentity: unknown
  readonly seedSchedule: unknown
}

export interface SupportedVersionTransition {
  readonly wireVersion: typeof SCALAR_SKETCH_WIRE_VERSION
  readonly producerVersion: typeof SCALAR_SKETCH_PACKAGE_VERSION
  readonly hashIdentity: AnyHashIdentity
  readonly seedSchedule: SeedScheduleIdentity
}

/**
 * Validate the independent producer, wire, hash, and schedule versions of a persisted envelope.
 *
 * Hash identity validation deliberately remains owned by `@knotkit/hash`.
 *
 * @throws {ScalarSketchParseError} With `UNSUPPORTED_WIRE_VERSION`,
 * `UNSUPPORTED_PRODUCER_VERSION`, or `UNSUPPORTED_SCHEDULE` for a transition
 * this package has not reviewed. `HashParseError` from `@knotkit/hash` surfaces
 * unchanged for an invalid hash identity.
 */
export function assertSupportedVersionTransition(input: VersionTransitionInput): SupportedVersionTransition {
  if (input.wireVersion !== SCALAR_SKETCH_WIRE_VERSION) {
    throw new ScalarSketchParseError(
      'UNSUPPORTED_WIRE_VERSION',
      'Scalar-sketch envelope has an unsupported wire version',
    )
  }
  if (input.producerVersion !== SCALAR_SKETCH_PACKAGE_VERSION) {
    throw new ScalarSketchParseError(
      'UNSUPPORTED_PRODUCER_VERSION',
      'Scalar-sketch envelope has an unsupported producer package version',
    )
  }

  rejectOversizedHashSeed(input.hashIdentity)
  const hashIdentity = deserializeHashIdentity(input.hashIdentity)
  const seedSchedule = parseSeedSchedule(input.seedSchedule)
  const supported = SUPPORTED_VERSION_TRANSITIONS.some(
    (row) =>
      row.wireVersion === input.wireVersion &&
      row.producerVersion === input.producerVersion &&
      row.hashKind === hashIdentity.kind &&
      row.hashVersion === hashIdentity.version &&
      row.seedSchedule.kind === seedSchedule.kind &&
      row.seedSchedule.version === seedSchedule.version,
  )

  if (!supported) {
    throw new ScalarSketchParseError('UNSUPPORTED_SCHEDULE', 'Scalar-sketch version combination is unsupported')
  }

  return {
    wireVersion: input.wireVersion,
    producerVersion: input.producerVersion,
    hashIdentity,
    seedSchedule,
  }
}

function rejectOversizedHashSeed(value: unknown): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, 'seed')
  if (
    descriptor !== undefined &&
    Object.hasOwn(descriptor, 'value') &&
    typeof descriptor.value === 'string' &&
    descriptor.value.length > UINT64_DECIMAL_MAX_LENGTH
  ) {
    throw new HashParseError('INVALID_SEED', 'Hash identity seed is outside the unsigned 64-bit domain')
  }
}

function parseSeedSchedule(value: unknown): SeedScheduleIdentity {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ScalarSketchParseError('UNSUPPORTED_SCHEDULE', 'Seed schedule identity is unsupported')
  }

  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length !== 2 || !Object.hasOwn(record, 'kind') || !Object.hasOwn(record, 'version')) {
    throw new ScalarSketchParseError('UNSUPPORTED_SCHEDULE', 'Seed schedule identity is unsupported')
  }

  if ((record.kind !== 'single' && record.kind !== 'splitmix64') || record.version !== 1) {
    throw new ScalarSketchParseError('UNSUPPORTED_SCHEDULE', 'Seed schedule identity is unsupported')
  }

  return record.kind === 'single' ? SINGLE_SEED_SCHEDULE : SPLITMIX64_SEED_SCHEDULE
}
