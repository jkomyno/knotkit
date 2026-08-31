import { HASH_PACKAGE_VERSION } from '@knotkit/hash'
import type { AnyHashIdentity } from '@knotkit/hash'
import type {
  BytesCountMinSketch,
  StringCountMinSketch,
  Uint32CountMinSketch,
  Uint64CountMinSketch,
} from '../count-min-sketch'
import { ScalarSketchInvalidInputError, ScalarSketchParseError } from '../errors'
import type { BytesHyperLogLog, StringHyperLogLog, Uint32HyperLogLog, Uint64HyperLogLog } from '../hyperloglog'
import type { BytesMinHash, StringMinHash, Uint32MinHash, Uint64MinHash } from '../minhash'
import type {
  BytesSplitBlockBloomFilter,
  StringSplitBlockBloomFilter,
  Uint32SplitBlockBloomFilter,
  Uint64SplitBlockBloomFilter,
} from '../split-block-bloom-filter'
import {
  SINGLE_SEED_SCHEDULE,
  SPLITMIX64_SEED_SCHEDULE,
  assertSupportedVersionTransition,
} from '../internal/compatibility'
import type { ScalarKind, SeedScheduleIdentity, SketchCompatibilityIdentity } from '../internal/compatibility'
import { COUNT_MIN_SEED_DOMAIN, createCountMinSketch } from '../internal/count-min-sketch'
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
import {
  COUNT_MIN_MAX_DEPTH,
  HYPERLOGLOG_MAX_PRECISION,
  HYPERLOGLOG_MIN_PRECISION,
  MINHASH_MAX_SIGNATURE_SIZE,
  MINHASH_MIN_SIGNATURE_SIZE,
  SCALAR_SKETCH_STATE_CAP_BYTES,
  UINT64_DECIMAL_MAX_LENGTH,
} from '../internal/validation'
import { SCALAR_SKETCH_PACKAGE_VERSION, SCALAR_SKETCH_WIRE_VERSION } from '../version'

const UINT32_MAX = 0xffff_ffff
const UINT64_MAX = 0xffff_ffff_ffff_ffffn
const BLOOM_WORDS_PER_BLOCK = 8
const MINHASH_WORDS_PER_COORDINATE = 2

export type ScalarSketch =
  | StringSplitBlockBloomFilter
  | BytesSplitBlockBloomFilter
  | Uint32SplitBlockBloomFilter
  | Uint64SplitBlockBloomFilter
  | StringHyperLogLog
  | BytesHyperLogLog
  | Uint32HyperLogLog
  | Uint64HyperLogLog
  | StringCountMinSketch
  | BytesCountMinSketch
  | Uint32CountMinSketch
  | Uint64CountMinSketch
  | StringMinHash
  | BytesMinHash
  | Uint32MinHash
  | Uint64MinHash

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
  const data = { counters: state.counters, totalWeight: state.totalWeight }
  switch (scalarKind) {
    case 'string': {
      const baseHash = bindScalarHash('string', hash.seed)
      const rows = deriveSplitMix64Seeds(hash.seed, COUNT_MIN_SEED_DOMAIN, config.depth).map((seed) =>
        bindScalarHash('string', seed),
      )
      return createCountMinSketch(baseHash, rows, config.width, data)
    }
    case 'bytes': {
      const baseHash = bindScalarHash('bytes', hash.seed)
      const rows = deriveSplitMix64Seeds(hash.seed, COUNT_MIN_SEED_DOMAIN, config.depth).map((seed) =>
        bindScalarHash('bytes', seed),
      )
      return createCountMinSketch(baseHash, rows, config.width, data)
    }
    case 'uint32': {
      const baseHash = bindScalarHash('uint32', hash.seed)
      const rows = deriveSplitMix64Seeds(hash.seed, COUNT_MIN_SEED_DOMAIN, config.depth).map((seed) =>
        bindScalarHash('uint32', seed),
      )
      return createCountMinSketch(baseHash, rows, config.width, data)
    }
    case 'uint64': {
      const baseHash = bindScalarHash('uint64', hash.seed)
      const rows = deriveSplitMix64Seeds(hash.seed, COUNT_MIN_SEED_DOMAIN, config.depth).map((seed) =>
        bindScalarHash('uint64', seed),
      )
      return createCountMinSketch(baseHash, rows, config.width, data)
    }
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

export function validateTransition(
  wireVersion: unknown,
  producerVersion: unknown,
  hash: { readonly kind: unknown; readonly version: unknown; readonly seed: unknown },
  seedSchedule: { readonly kind: unknown; readonly version: unknown },
): { readonly hashIdentity: AnyHashIdentity; readonly seedSchedule: SeedScheduleIdentity } {
  const transition = assertSupportedVersionTransition({
    wireVersion,
    producerVersion,
    hashIdentity: hash,
    seedSchedule,
  })
  return { hashIdentity: transition.hashIdentity, seedSchedule: transition.seedSchedule }
}

export function assertFamilySchedule(
  kind: PersistedScalarSketchState['identity']['kind'],
  schedule: SeedScheduleIdentity,
): void {
  const expected = kind === 'count-min-sketch' || kind === 'minhash' ? SPLITMIX64_SEED_SCHEDULE : SINGLE_SEED_SCHEDULE
  if (schedule.kind !== expected.kind || schedule.version !== expected.version) {
    throw new ScalarSketchParseError('INVALID_STATE', `The ${kind} seed schedule does not match its v1 state layout`)
  }
}

export function requireSketchKind(value: unknown): PersistedScalarSketchState['identity']['kind'] {
  if (
    value !== 'split-block-bloom-filter' &&
    value !== 'hyperloglog' &&
    value !== 'count-min-sketch' &&
    value !== 'minhash'
  ) {
    throw new ScalarSketchParseError('UNKNOWN_KIND', 'Scalar-sketch envelope names an unknown sketch kind')
  }
  return value
}

export function requireScalarKind(value: unknown): ScalarKind {
  if (value !== 'string' && value !== 'bytes' && value !== 'uint32' && value !== 'uint64') {
    throw new ScalarSketchParseError('UNKNOWN_SCALAR_KIND', 'Scalar-sketch envelope names an unknown scalar kind')
  }
  return value
}

export function requirePlainRecord(
  value: unknown,
  exactKeys: readonly string[],
  context: string,
): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must be a plain object with exact keys`)
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) {
    throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must not have inherited fields`)
  }
  const keys = Reflect.ownKeys(value)
  if (keys.length !== exactKeys.length || keys.some((key) => typeof key !== 'string' || !exactKeys.includes(key))) {
    throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must contain exactly the documented own fields`)
  }

  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of exactKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) {
      throw new ScalarSketchParseError('INVALID_SHAPE', `${context}.${key} must be an own data property`)
    }
    result[key] = descriptor.value
  }
  return result
}

export function requireUint32Array(value: unknown, expectedLength: number, context: string): Uint32Array {
  validateDenseUnsignedIntegerArray(value, expectedLength, UINT32_MAX, context)
  const result = new Uint32Array(expectedLength)
  copyValidatedDenseArray(value, result)
  return result
}

export function requireUint8Array(value: unknown, expectedLength: number, context: string): Uint8Array {
  validateDenseUnsignedIntegerArray(value, expectedLength, 0xff, context)
  const result = new Uint8Array(expectedLength)
  copyValidatedDenseArray(value, result)
  return result
}

function validateDenseUnsignedIntegerArray(
  value: unknown,
  expectedLength: number,
  maximum: number,
  context: string,
): asserts value is readonly number[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must be a plain dense array`)
  }
  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length')
  if (
    lengthDescriptor === undefined ||
    !Object.hasOwn(lengthDescriptor, 'value') ||
    lengthDescriptor.value !== expectedLength
  ) {
    throw new ScalarSketchParseError('INVALID_STATE', `${context} has an invalid length`)
  }

  let elementCount = 0
  for (const key in value) {
    if (!Object.hasOwn(value, key)) {
      continue
    }
    if (!isExpectedArrayIndex(key, expectedLength)) {
      throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must not contain holes or extra fields`)
    }
    elementCount += 1
  }
  if (elementCount !== expectedLength || Object.getOwnPropertySymbols(value).length !== 0) {
    throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must not contain holes or extra fields`)
  }

  for (let index = 0; index < expectedLength; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
    if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) {
      throw new ScalarSketchParseError('INVALID_SHAPE', `${context} must contain only own data elements`)
    }
    requireUnsignedInteger(descriptor.value, maximum, `${context}[${index}]`)
  }
}

function copyValidatedDenseArray(value: readonly number[], target: Uint32Array | Uint8Array): void {
  for (let index = 0; index < target.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
    target[index] = descriptor?.value as number
  }
}

export function requireUnsignedInteger(value: unknown, maximum: number, context: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0 ||
    value > maximum
  ) {
    throw new ScalarSketchParseError('INVALID_STATE', `${context} must be a canonical unsigned integer`)
  }
  return value
}

export function requireCanonicalUint64(value: unknown, context: string): bigint {
  if (typeof value !== 'string' || value.length > UINT64_DECIMAL_MAX_LENGTH || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new ScalarSketchParseError('INVALID_STATE', `${context} must be a canonical unsigned decimal string`)
  }
  const parsed = BigInt(value)
  if (parsed > UINT64_MAX) {
    throw new ScalarSketchParseError('INVALID_STATE', `${context} is outside the unsigned 64-bit domain`)
  }
  return parsed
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

export function validateBloomDimensions(blockCountValue: unknown): {
  readonly blockCount: number
  readonly wordCount: number
} {
  const blockCount = requireUnsignedInteger(blockCountValue, UINT32_MAX, 'Bloom blockCount')
  if (blockCount < 1 || !isPowerOfTwo(blockCount)) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom blockCount must be a positive power of two')
  }
  checkedProductStateByteLength(blockCount, BLOOM_WORDS_PER_BLOCK, Uint32Array.BYTES_PER_ELEMENT, 'Bloom state')
  return { blockCount, wordCount: blockCount * BLOOM_WORDS_PER_BLOCK }
}

export function validateHyperLogLogDimensions(precisionValue: unknown): {
  readonly precision: number
  readonly registerCount: number
} {
  const precision = requireUnsignedInteger(precisionValue, UINT32_MAX, 'HyperLogLog precision')
  if (precision < HYPERLOGLOG_MIN_PRECISION || precision > HYPERLOGLOG_MAX_PRECISION) {
    throw new ScalarSketchParseError(
      'INVALID_STATE',
      `HyperLogLog precision must be ${HYPERLOGLOG_MIN_PRECISION} through ${HYPERLOGLOG_MAX_PRECISION}`,
    )
  }
  const registerCount = 2 ** precision
  checkedStateByteLength(registerCount, Uint8Array.BYTES_PER_ELEMENT, 'HyperLogLog state')
  return { precision, registerCount }
}

export function validateCountMinDimensions(
  widthValue: unknown,
  depthValue: unknown,
  counterBitsValue: unknown,
): { readonly width: number; readonly depth: number; readonly counterCount: number } {
  const width = requireUnsignedInteger(widthValue, UINT32_MAX, 'Count-Min width')
  const depth = requireUnsignedInteger(depthValue, UINT32_MAX, 'Count-Min depth')
  if (width < 4 || !isPowerOfTwo(width) || depth < 1 || depth > COUNT_MIN_MAX_DEPTH || counterBitsValue !== 32) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min dimensions or counter width are invalid for v1')
  }
  checkedProductStateByteLength(width, depth, Uint32Array.BYTES_PER_ELEMENT, 'Count-Min state')
  return { width, depth, counterCount: width * depth }
}

export function validateMinHashDimensions(signatureSizeValue: unknown): {
  readonly signatureSize: number
  readonly wordCount: number
} {
  const signatureSize = requireUnsignedInteger(signatureSizeValue, UINT32_MAX, 'MinHash signatureSize')
  if (
    signatureSize < MINHASH_MIN_SIGNATURE_SIZE ||
    signatureSize > MINHASH_MAX_SIGNATURE_SIZE ||
    !isPowerOfTwo(signatureSize)
  ) {
    throw new ScalarSketchParseError('INVALID_STATE', 'MinHash signatureSize is invalid for v1')
  }
  checkedProductStateByteLength(
    signatureSize,
    MINHASH_WORDS_PER_COORDINATE,
    Uint32Array.BYTES_PER_ELEMENT,
    'MinHash state',
  )
  return { signatureSize, wordCount: signatureSize * MINHASH_WORDS_PER_COORDINATE }
}

export function validateBloomState(words: ArrayLike<number>, updateCount: bigint): void {
  let allZero = true
  for (let index = 0; index < words.length; index += 1) {
    if (words[index] !== 0) {
      allZero = false
      break
    }
  }
  if ((updateCount === 0n) !== allZero) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom empty state is not canonical')
  }
}

export function validateHyperLogLogState(registers: ArrayLike<number>, precision: number): void {
  const maximumRank = 65 - precision
  for (let index = 0; index < registers.length; index += 1) {
    if (registers[index] > maximumRank) {
      throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog register exceeds the precision-specific rank')
    }
  }
}

export function validateCountMinState(
  counters: ArrayLike<number>,
  width: number,
  depth: number,
  totalWeight: number,
): void {
  for (let row = 0; row < depth; row += 1) {
    let rowSum = 0
    for (let column = 0; column < width; column += 1) {
      rowSum += counters[row * width + column]
      if (rowSum > totalWeight) {
        throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min row sum exceeds totalWeight')
      }
    }
    if (rowSum !== totalWeight) {
      throw new ScalarSketchParseError('INVALID_STATE', 'Every Count-Min row sum must equal totalWeight')
    }
  }
}

export function validateMinHashState(signatureWords: ArrayLike<number>, observed: boolean): void {
  if (observed) {
    return
  }
  for (let index = 0; index < signatureWords.length; index += 1) {
    if (signatureWords[index] !== UINT32_MAX) {
      throw new ScalarSketchParseError(
        'INVALID_STATE',
        'Unobserved MinHash state must use the canonical all-max signature',
      )
    }
  }
}

export function canonicalHashRecord(identity: AnyHashIdentity): {
  readonly kind: 'xxh64'
  readonly version: typeof HASH_PACKAGE_VERSION
  readonly seed: string
} {
  return { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed: identity.seed.toString() }
}

export function canonicalScheduleRecord(identity: SeedScheduleIdentity): SeedScheduleIdentity {
  return { kind: identity.kind, version: identity.version }
}

export const CURRENT_WIRE_VERSION: 1 = SCALAR_SKETCH_WIRE_VERSION
export const CURRENT_PRODUCER_VERSION: '0.1.0' = SCALAR_SKETCH_PACKAGE_VERSION
export const MAX_UINT32: number = UINT32_MAX

function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(Math.log2(value))
}

function isExpectedArrayIndex(key: string, expectedLength: number): boolean {
  const index = Number(key)
  return Number.isSafeInteger(index) && index >= 0 && index < expectedLength && String(index) === key
}
