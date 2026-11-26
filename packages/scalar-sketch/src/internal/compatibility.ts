import type { AnyHashIdentity } from 'knotkit/hash'
import { ScalarSketchInvalidInputError } from '../errors'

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
