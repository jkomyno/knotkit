import { KNOTKIT_PACKAGE_VERSION } from 'knotkit/wire'
import { HASH_IDENTITY_VERSION } from 'knotkit/hash'
import type { AnyHashIdentity } from 'knotkit/hash'
import { ScalarSketchInvalidInputError, ScalarSketchParseError } from '../errors'
import { SINGLE_SEED_SCHEDULE, SPLITMIX64_SEED_SCHEDULE } from '../internal/compatibility'
import type { ScalarKind, SeedScheduleIdentity, SketchCompatibilityIdentity } from '../internal/compatibility'
import { buildCountMinSketch } from '../internal/count-min-sketch'
import type { CountMinSketchData } from '../internal/count-min-sketch'
import { bindScalarHash } from '../internal/hash'
import { createHyperLogLog } from '../internal/hyperloglog'
import type { HyperLogLogData } from '../internal/hyperloglog'
import { createMinHash, MINHASH_SEED_DOMAIN } from '../internal/minhash'
import type { MinHashData } from '../internal/minhash'
import { deriveSplitMix64Seeds } from '../internal/seed-schedule'
import { createSplitBlockBloomFilter } from '../internal/split-block-bloom-filter'
import type { SplitBlockBloomFilterData } from '../internal/split-block-bloom-filter'
import { readInternalState } from '../internal/state'
import { SCALAR_SKETCH_STATE_CAP_BYTES } from '../internal/validation'
import type { ScalarSketch } from '../scalar-sketch'

export interface PersistedSplitBlockBloomState {
  readonly kind: 'split-block-bloom-filter'
  readonly identity: SketchCompatibilityIdentity<'split-block-bloom-filter'>
  readonly words: Uint32Array
  readonly updateCount: bigint
}

export interface PersistedHyperLogLogState {
  readonly kind: 'hyperloglog'
  readonly identity: SketchCompatibilityIdentity<'hyperloglog'>
  readonly registers: Uint8Array
}

export interface PersistedCountMinState {
  readonly kind: 'count-min-sketch'
  readonly identity: SketchCompatibilityIdentity<'count-min-sketch'>
  readonly counters: Uint32Array
  readonly totalWeight: number
}

export interface PersistedMinHashState {
  readonly kind: 'minhash'
  readonly identity: SketchCompatibilityIdentity<'minhash'>
  readonly signatureWords: Uint32Array
  readonly observed: boolean
}

export type PersistedScalarSketchState =
  | PersistedSplitBlockBloomState
  | PersistedHyperLogLogState
  | PersistedCountMinState
  | PersistedMinHashState

export function captureScalarSketchState(sketch: ScalarSketch): PersistedScalarSketchState {
  if (sketch === null || typeof sketch !== 'object') {
    throw new ScalarSketchInvalidInputError(
      'FOREIGN_STRUCTURE',
      'Scalar-sketch serialization accepts only structures produced by this package',
    )
  }
  const kind = (sketch as { readonly kind?: unknown }).kind
  switch (kind) {
    case 'split-block-bloom-filter': {
      const { identity, data } = readInternalState<'split-block-bloom-filter', SplitBlockBloomFilterData>(
        sketch,
        'split-block-bloom-filter',
      )
      return { kind: 'split-block-bloom-filter', identity, words: data.words, updateCount: data.updateAttempts }
    }
    case 'hyperloglog': {
      const { identity, data } = readInternalState<'hyperloglog', HyperLogLogData>(sketch, 'hyperloglog')
      return { kind: 'hyperloglog', identity, registers: data.registers }
    }
    case 'count-min-sketch': {
      const { identity, data } = readInternalState<'count-min-sketch', CountMinSketchData>(sketch, 'count-min-sketch')
      return { kind: 'count-min-sketch', identity, counters: data.counters, totalWeight: data.totalWeight }
    }
    case 'minhash': {
      const { identity, data } = readInternalState<'minhash', MinHashData>(sketch, 'minhash')
      return { kind: 'minhash', identity, signatureWords: data.signatureWords, observed: data.observed }
    }
    default:
      throw new ScalarSketchInvalidInputError(
        'FOREIGN_STRUCTURE',
        'Scalar-sketch serialization accepts only structures produced by this package',
      )
  }
}

export function restoreScalarSketchState(state: PersistedScalarSketchState): ScalarSketch {
  switch (state.kind) {
    case 'split-block-bloom-filter':
      return restoreBloom(state)
    case 'hyperloglog':
      return restoreHyperLogLog(state)
    case 'count-min-sketch':
      return restoreCountMin(state)
    case 'minhash':
      return restoreMinHash(state)
  }
}

function restoreBloom(state: PersistedSplitBlockBloomState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const data = { words: state.words, updateAttempts: state.updateCount }
  switch (scalarKind) {
    case 'string':
      return createSplitBlockBloomFilter(bindScalarHash('string', hash.seed), config.blockCount, data)
    case 'bytes':
      return createSplitBlockBloomFilter(bindScalarHash('bytes', hash.seed), config.blockCount, data)
    case 'uint32':
      return createSplitBlockBloomFilter(bindScalarHash('uint32', hash.seed), config.blockCount, data)
    case 'uint64':
      return createSplitBlockBloomFilter(bindScalarHash('uint64', hash.seed), config.blockCount, data)
  }
}

function restoreHyperLogLog(state: PersistedHyperLogLogState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const data = { registers: state.registers }
  switch (scalarKind) {
    case 'string':
      return createHyperLogLog(bindScalarHash('string', hash.seed), config.precision, data)
    case 'bytes':
      return createHyperLogLog(bindScalarHash('bytes', hash.seed), config.precision, data)
    case 'uint32':
      return createHyperLogLog(bindScalarHash('uint32', hash.seed), config.precision, data)
    case 'uint64':
      return createHyperLogLog(bindScalarHash('uint64', hash.seed), config.precision, data)
  }
}

function restoreCountMin(state: PersistedCountMinState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const options = { width: config.width, depth: config.depth, seed: hash.seed }
  const data = { counters: state.counters, totalWeight: state.totalWeight }
  switch (scalarKind) {
    case 'string':
      return buildCountMinSketch((seed) => bindScalarHash('string', seed), options, data)
    case 'bytes':
      return buildCountMinSketch((seed) => bindScalarHash('bytes', seed), options, data)
    case 'uint32':
      return buildCountMinSketch((seed) => bindScalarHash('uint32', seed), options, data)
    case 'uint64':
      return buildCountMinSketch((seed) => bindScalarHash('uint64', seed), options, data)
  }
}

function restoreMinHash(state: PersistedMinHashState): ScalarSketch {
  const { scalarKind, hash, config } = state.identity
  const data = { signatureWords: state.signatureWords, observed: state.observed }
  switch (scalarKind) {
    case 'string': {
      const baseHash = bindScalarHash('string', hash.seed)
      const coordinates = deriveSplitMix64Seeds(hash.seed, MINHASH_SEED_DOMAIN, config.signatureSize).map((seed) =>
        bindScalarHash('string', seed),
      )
      return createMinHash(baseHash, coordinates, data)
    }
    case 'bytes': {
      const baseHash = bindScalarHash('bytes', hash.seed)
      const coordinates = deriveSplitMix64Seeds(hash.seed, MINHASH_SEED_DOMAIN, config.signatureSize).map((seed) =>
        bindScalarHash('bytes', seed),
      )
      return createMinHash(baseHash, coordinates, data)
    }
    case 'uint32': {
      const baseHash = bindScalarHash('uint32', hash.seed)
      const coordinates = deriveSplitMix64Seeds(hash.seed, MINHASH_SEED_DOMAIN, config.signatureSize).map((seed) =>
        bindScalarHash('uint32', seed),
      )
      return createMinHash(baseHash, coordinates, data)
    }
    case 'uint64': {
      const baseHash = bindScalarHash('uint64', hash.seed)
      const coordinates = deriveSplitMix64Seeds(hash.seed, MINHASH_SEED_DOMAIN, config.signatureSize).map((seed) =>
        bindScalarHash('uint64', seed),
      )
      return createMinHash(baseHash, coordinates, data)
    }
  }
}

export function makeIdentity<Kind extends PersistedScalarSketchState['identity']['kind']>(
  kind: Kind,
  scalarKind: ScalarKind,
  hashIdentity: AnyHashIdentity,
  seedSchedule: SeedScheduleIdentity,
  config: SketchCompatibilityIdentity<Kind>['config'],
): SketchCompatibilityIdentity<Kind> {
  return { kind, scalarKind, hash: hashIdentity, seedSchedule, config } as SketchCompatibilityIdentity<Kind>
}

export function assertFamilySchedule(
  kind: PersistedScalarSketchState['identity']['kind'],
  schedule: SeedScheduleIdentity,
): void {
  const expected = kind === 'count-min-sketch' || kind === 'minhash' ? SPLITMIX64_SEED_SCHEDULE : SINGLE_SEED_SCHEDULE
  if (schedule.kind !== expected.kind || schedule.version !== expected.version) {
    throw new ScalarSketchParseError('INVALID_STATE', `The ${kind} seed schedule does not match its family`)
  }
}

export function checkedStateByteLength(elementCount: number, bytesPerElement: number, context: string): number {
  if (elementCount > Math.floor(SCALAR_SKETCH_STATE_CAP_BYTES / bytesPerElement)) {
    throw new ScalarSketchParseError(
      'STATE_TOO_LARGE',
      `${context} exceeds the ${SCALAR_SKETCH_STATE_CAP_BYTES}-byte decoded-state cap`,
    )
  }
  return elementCount * bytesPerElement
}

export function checkedProductStateByteLength(
  left: number,
  right: number,
  bytesPerElement: number,
  context: string,
): number {
  const maximumElements = Math.floor(SCALAR_SKETCH_STATE_CAP_BYTES / bytesPerElement)
  if (right === 0 || left > Math.floor(maximumElements / right)) {
    throw new ScalarSketchParseError(
      'STATE_TOO_LARGE',
      `${context} exceeds the ${SCALAR_SKETCH_STATE_CAP_BYTES}-byte decoded-state cap`,
    )
  }
  return left * right * bytesPerElement
}

export function assertStateLength(state: Uint8Array, expected: number): void {
  if (state.byteLength !== expected) {
    throw new ScalarSketchParseError('INVALID_SECTION_GEOMETRY', 'Scalar-sketch state section length is invalid')
  }
}

export function writeUint32Values(view: DataView, offset: number, values: Uint32Array): void {
  for (let index = 0; index < values.length; index += 1) {
    view.setUint32(offset + index * Uint32Array.BYTES_PER_ELEMENT, values[index], true)
  }
}

export function copyNumbers(source: Uint8Array | Uint32Array): number[] {
  // oxlint-disable-next-line unicorn/no-new-array
  const values = new Array<number>(source.length)
  for (let index = 0; index < source.length; index += 1) {
    values[index] = source[index]
  }
  return values
}

export function canonicalHashRecord(identity: AnyHashIdentity): {
  readonly kind: 'xxh64'
  readonly version: typeof HASH_IDENTITY_VERSION
  readonly seed: string
} {
  return { kind: 'xxh64', version: HASH_IDENTITY_VERSION, seed: identity.seed.toString() }
}

export function canonicalScheduleRecord(identity: SeedScheduleIdentity): SeedScheduleIdentity {
  return { kind: identity.kind, version: identity.version }
}

export const CURRENT_PRODUCER_VERSION: string = KNOTKIT_PACKAGE_VERSION
export const MAX_UINT32: number = 0xffff_ffff

export function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(Math.log2(value))
}
