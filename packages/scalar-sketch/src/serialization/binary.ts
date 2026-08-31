import { ScalarSketchParseError } from '../errors'
import type { ScalarKind, SketchKind } from '../internal/compatibility'
import type { ScalarSketch } from './support'
import {
  CURRENT_PRODUCER_VERSION,
  CURRENT_WIRE_VERSION,
  MAX_UINT32,
  assertFamilySchedule,
  captureScalarSketchState,
  makeIdentity,
  requireScalarKind,
  requireSketchKind,
  restoreScalarSketchState,
  validateBloomDimensions,
  validateCountMinDimensions,
  validateHyperLogLogDimensions,
  validateMinHashDimensions,
  validateTransition,
} from './support'

const HEADER_BYTES = 48
const MAGIC_0 = 0x4b
const MAGIC_1 = 0x4b
const MAGIC_2 = 0x53
const MAGIC_3 = 0x4b
const HYPERLOGLOG_BIT_LAYOUT_TAG = 1

/*
 * Canonical binary v1 header (48 bytes). Every multi-byte field is little-endian.
 *
 *  0                 4 5 6 7 8 9 10             12                  18
 * +-------------------+-+-+-+-+-+----------------+-------------------+
 * | ASCII magic "KKSK" |v|k|s|h|q|Q| flags (u16)  | producer SemVer   |
 * +-------------------+-+-+-+-+-+----------------+-------------------+
 * 24                 28                32                            40
 * +-------------------+-----------------+-----------------------------+
 * | header bytes (48) | payload bytes   | unsigned XXH64 seed (u64)   |
 * +-------------------+-----------------+-----------------------------+
 * 40       44       48
 * +---------+--------+
 * | meta 1  | meta 2 |
 * +---------+--------+
 *
 * v=wire version, k=sketch kind, s=scalar kind, h=hash kind,
 * q=seed-schedule tag, Q=seed-schedule version. Every multi-byte field is
 * little-endian. Producer and hash SemVer values each use three u16 fields.
 *
 * Family metadata/payload:
 * - Bloom: blockCount, zero; updateCount u64 then blockCount * 8 u32 words.
 * - HyperLogLog: precision, bit-layout tag 1; 2^precision u8 registers.
 * - Count-Min: width, depth in bits 0..7 plus counterBits in bits 8..15;
 *   totalWeight u32 then width * depth u32 row-major counters.
 * - MinHash: signatureSize, observed 0/1; signatureSize * 2 u32 low/high words.
 */

/**
 * Serialize exact scalar-sketch state into canonical binary v1 bytes.
 *
 * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE` or
 * `WRONG_FAMILY` when the value was not produced by this package.
 */
export function serializeScalarSketchBinary(sketch: ScalarSketch): Uint8Array {
  const captured = captureScalarSketchState(sketch)
  const payloadLength = payloadByteLength(captured)
  const bytes = new Uint8Array(HEADER_BYTES + payloadLength)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const producer = semverParts(CURRENT_PRODUCER_VERSION)
  const hashVersion = semverParts(captured.identity.hash.version)

  bytes[0] = MAGIC_0
  bytes[1] = MAGIC_1
  bytes[2] = MAGIC_2
  bytes[3] = MAGIC_3
  view.setUint8(4, CURRENT_WIRE_VERSION)
  view.setUint8(5, sketchKindTag(captured.identity.kind))
  view.setUint8(6, scalarKindTag(captured.identity.scalarKind))
  view.setUint8(7, 1)
  view.setUint8(8, scheduleTag(captured.identity.seedSchedule.kind))
  view.setUint8(9, captured.identity.seedSchedule.version)
  view.setUint16(10, 0, true)
  writeSemver(view, 12, producer)
  writeSemver(view, 18, hashVersion)
  view.setUint32(24, HEADER_BYTES, true)
  view.setUint32(28, payloadLength, true)
  view.setBigUint64(32, captured.identity.hash.seed, true)

  switch (captured.kind) {
    case 'split-block-bloom-filter':
      view.setUint32(40, captured.identity.config.blockCount, true)
      view.setUint32(44, 0, true)
      view.setBigUint64(HEADER_BYTES, captured.updateCount, true)
      writeUint32Values(view, HEADER_BYTES + BigUint64Array.BYTES_PER_ELEMENT, captured.words)
      break
    case 'hyperloglog':
      view.setUint32(40, captured.identity.config.precision, true)
      view.setUint32(44, HYPERLOGLOG_BIT_LAYOUT_TAG, true)
      bytes.set(captured.registers, HEADER_BYTES)
      break
    case 'count-min-sketch':
      view.setUint32(40, captured.identity.config.width, true)
      view.setUint32(44, captured.identity.config.depth | (captured.identity.config.counterBits << 8), true)
      view.setUint32(HEADER_BYTES, captured.totalWeight, true)
      writeUint32Values(view, HEADER_BYTES + Uint32Array.BYTES_PER_ELEMENT, captured.counters)
      break
    case 'minhash':
      view.setUint32(40, captured.identity.config.signatureSize, true)
      view.setUint32(44, captured.observed ? 1 : 0, true)
      writeUint32Values(view, HEADER_BYTES, captured.signatureWords)
      break
  }

  return bytes
}

/**
 * Restore exact state from untrusted canonical binary v1 bytes.
 * Header, dimensions, declared lengths, state bounds, and family invariants
 * are checked before mutable typed state is allocated.
 *
 * @throws {ScalarSketchParseError} For malformed envelopes, unsupported
 * scalar-sketch versions, unknown discriminants, or invalid family state.
 * @throws {HashParseError} From `@knotkit/hash` for invalid hash identities.
 */
export function restoreScalarSketchBinary(value: unknown): ScalarSketch {
  if (!(value instanceof Uint8Array)) {
    throw new ScalarSketchParseError('INVALID_SHAPE', 'Scalar-sketch binary input must be a Uint8Array')
  }
  if (!(value.buffer instanceof ArrayBuffer)) {
    throw new ScalarSketchParseError(
      'INVALID_SHAPE',
      'Scalar-sketch binary input must be backed by an ordinary ArrayBuffer',
    )
  }
  if (value.byteLength < HEADER_BYTES) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Scalar-sketch binary input is truncated')
  }
  const view = new DataView(value.buffer, value.byteOffset, value.byteLength)
  if (value[0] !== MAGIC_0 || value[1] !== MAGIC_1 || value[2] !== MAGIC_2 || value[3] !== MAGIC_3) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Scalar-sketch binary input has invalid magic bytes')
  }
  if (view.getUint16(10, true) !== 0) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Scalar-sketch binary reserved flags must be zero')
  }
  const headerLength = view.getUint32(24, true)
  const payloadLength = view.getUint32(28, true)
  if (headerLength !== HEADER_BYTES) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Scalar-sketch binary header length is invalid')
  }
  if (payloadLength !== value.byteLength - HEADER_BYTES) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Scalar-sketch binary payload length is invalid')
  }

  const kind = requireSketchKind(sketchKindFromTag(view.getUint8(5)))
  const scalarKind = requireScalarKind(scalarKindFromTag(view.getUint8(6)))
  const producerVersion = readSemver(view, 12)
  const hashVersion = readSemver(view, 18)
  const hashKind = view.getUint8(7) === 1 ? 'xxh64' : `unknown-${view.getUint8(7)}`
  const scheduleKind = scheduleKindFromTag(view.getUint8(8))
  const transition = validateTransition(
    view.getUint8(4),
    producerVersion,
    { kind: hashKind, version: hashVersion, seed: view.getBigUint64(32, true).toString() },
    { kind: scheduleKind, version: view.getUint8(9) },
  )
  assertFamilySchedule(kind, transition.seedSchedule)

  const metadata1 = view.getUint32(40, true)
  const metadata2 = view.getUint32(44, true)
  switch (kind) {
    case 'split-block-bloom-filter':
      return restoreBloom(view, payloadLength, metadata1, metadata2, scalarKind, transition)
    case 'hyperloglog':
      return restoreHyperLogLog(value, payloadLength, metadata1, metadata2, scalarKind, transition)
    case 'count-min-sketch':
      return restoreCountMin(view, payloadLength, metadata1, metadata2, scalarKind, transition)
    case 'minhash':
      return restoreMinHash(view, payloadLength, metadata1, metadata2, scalarKind, transition)
  }
}

interface Transition {
  readonly hashIdentity: ReturnType<typeof validateTransition>['hashIdentity']
  readonly seedSchedule: ReturnType<typeof validateTransition>['seedSchedule']
}

function restoreBloom(
  view: DataView,
  payloadLength: number,
  blockCountValue: number,
  reservedMetadata: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (reservedMetadata !== 0) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Bloom reserved family metadata must be zero')
  }
  const { blockCount, wordCount } = validateBloomDimensions(blockCountValue)
  assertPayloadLength(payloadLength, BigUint64Array.BYTES_PER_ELEMENT + wordCount * Uint32Array.BYTES_PER_ELEMENT)
  const updateCount = view.getBigUint64(HEADER_BYTES, true)
  let allZero = true
  for (let index = 0; index < wordCount; index += 1) {
    if (view.getUint32(HEADER_BYTES + 8 + index * 4, true) !== 0) {
      allZero = false
    }
  }
  if ((updateCount === 0n) !== allZero) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Bloom empty state is not canonical')
  }
  const words = readUint32Values(view, HEADER_BYTES + 8, wordCount)
  return restoreScalarSketchState({
    kind: 'split-block-bloom-filter',
    identity: makeIdentity('split-block-bloom-filter', scalarKind, transition.hashIdentity, transition.seedSchedule, {
      blockCount,
    }),
    words,
    updateCount,
  })
}

function restoreHyperLogLog(
  bytes: Uint8Array,
  payloadLength: number,
  precisionValue: number,
  bitLayoutTag: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (bitLayoutTag !== HYPERLOGLOG_BIT_LAYOUT_TAG) {
    throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog bit allocation is invalid for v1')
  }
  const { precision, registerCount } = validateHyperLogLogDimensions(precisionValue)
  assertPayloadLength(payloadLength, registerCount)
  const maximumRank = 65 - precision
  for (let index = 0; index < registerCount; index += 1) {
    if (bytes[HEADER_BYTES + index] > maximumRank) {
      throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog register exceeds the precision-specific rank')
    }
  }
  const registers = bytes.slice(HEADER_BYTES)
  return restoreScalarSketchState({
    kind: 'hyperloglog',
    identity: makeIdentity('hyperloglog', scalarKind, transition.hashIdentity, transition.seedSchedule, {
      precision,
      indexBits: 'high',
      rankBits: 'remaining',
    }),
    registers,
  })
}

function restoreCountMin(
  view: DataView,
  payloadLength: number,
  widthValue: number,
  packedMetadata: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (packedMetadata >>> 16 !== 0) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Count-Min reserved family metadata must be zero')
  }
  const depth = packedMetadata & 0xff
  const counterBits = (packedMetadata >>> 8) & 0xff
  const dimensions = validateCountMinDimensions(widthValue, depth, counterBits)
  assertPayloadLength(payloadLength, 4 + dimensions.counterCount * Uint32Array.BYTES_PER_ELEMENT)
  const totalWeight = view.getUint32(HEADER_BYTES, true)
  for (let row = 0; row < dimensions.depth; row += 1) {
    let rowSum = 0
    for (let column = 0; column < dimensions.width; column += 1) {
      const index = row * dimensions.width + column
      rowSum += view.getUint32(HEADER_BYTES + 4 + index * 4, true)
      if (rowSum > totalWeight) {
        throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min row sum exceeds totalWeight')
      }
    }
    if (rowSum !== totalWeight) {
      throw new ScalarSketchParseError('INVALID_STATE', 'Every Count-Min row sum must equal totalWeight')
    }
  }
  const counters = readUint32Values(view, HEADER_BYTES + 4, dimensions.counterCount)
  return restoreScalarSketchState({
    kind: 'count-min-sketch',
    identity: makeIdentity('count-min-sketch', scalarKind, transition.hashIdentity, transition.seedSchedule, {
      width: dimensions.width,
      depth: dimensions.depth,
      counterBits: 32,
    }),
    counters,
    totalWeight,
  })
}

function restoreMinHash(
  view: DataView,
  payloadLength: number,
  signatureSizeValue: number,
  observedValue: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (observedValue !== 0 && observedValue !== 1) {
    throw new ScalarSketchParseError('INVALID_STATE', 'MinHash observed metadata must be zero or one')
  }
  const { signatureSize, wordCount } = validateMinHashDimensions(signatureSizeValue)
  assertPayloadLength(payloadLength, wordCount * Uint32Array.BYTES_PER_ELEMENT)
  if (observedValue === 0) {
    for (let index = 0; index < wordCount; index += 1) {
      if (view.getUint32(HEADER_BYTES + index * 4, true) !== MAX_UINT32) {
        throw new ScalarSketchParseError(
          'INVALID_STATE',
          'Unobserved MinHash state must use the canonical all-max signature',
        )
      }
    }
  }
  const signatureWords = readUint32Values(view, HEADER_BYTES, wordCount)
  return restoreScalarSketchState({
    kind: 'minhash',
    identity: makeIdentity('minhash', scalarKind, transition.hashIdentity, transition.seedSchedule, {
      signatureSize,
    }),
    signatureWords,
    observed: observedValue === 1,
  })
}

function payloadByteLength(state: ReturnType<typeof captureScalarSketchState>): number {
  switch (state.kind) {
    case 'split-block-bloom-filter':
      return 8 + state.words.byteLength
    case 'hyperloglog':
      return state.registers.byteLength
    case 'count-min-sketch':
      return 4 + state.counters.byteLength
    case 'minhash':
      return state.signatureWords.byteLength
  }
}

function assertPayloadLength(actual: number, expected: number): void {
  if (actual !== expected) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Scalar-sketch binary family payload length is invalid')
  }
}

function writeUint32Values(view: DataView, offset: number, values: Uint32Array): void {
  for (let index = 0; index < values.length; index += 1) {
    view.setUint32(offset + index * Uint32Array.BYTES_PER_ELEMENT, values[index], true)
  }
}

function readUint32Values(view: DataView, offset: number, count: number): Uint32Array {
  const result = new Uint32Array(count)
  for (let index = 0; index < count; index += 1) {
    result[index] = view.getUint32(offset + index * Uint32Array.BYTES_PER_ELEMENT, true)
  }
  return result
}

function sketchKindTag(kind: SketchKind): number {
  switch (kind) {
    case 'split-block-bloom-filter':
      return 1
    case 'hyperloglog':
      return 2
    case 'count-min-sketch':
      return 3
    case 'minhash':
      return 4
  }
}

function sketchKindFromTag(tag: number): unknown {
  switch (tag) {
    case 1:
      return 'split-block-bloom-filter'
    case 2:
      return 'hyperloglog'
    case 3:
      return 'count-min-sketch'
    case 4:
      return 'minhash'
    default:
      return tag
  }
}

function scalarKindTag(kind: ScalarKind): number {
  switch (kind) {
    case 'string':
      return 1
    case 'bytes':
      return 2
    case 'uint32':
      return 3
    case 'uint64':
      return 4
  }
}

function scalarKindFromTag(tag: number): unknown {
  switch (tag) {
    case 1:
      return 'string'
    case 2:
      return 'bytes'
    case 3:
      return 'uint32'
    case 4:
      return 'uint64'
    default:
      return tag
  }
}

function scheduleTag(kind: 'single' | 'splitmix64'): number {
  return kind === 'single' ? 1 : 2
}

function scheduleKindFromTag(tag: number): unknown {
  if (tag === 1) {
    return 'single'
  }
  if (tag === 2) {
    return 'splitmix64'
  }
  return `unknown-${tag}`
}

type SemverParts = readonly [major: number, minor: number, patch: number]

function semverParts(version: string): SemverParts {
  const parts = version.split('.').map(Number)
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 0xffff)) {
    throw new ScalarSketchParseError('INVALID_ENVELOPE', 'Internal package SemVer cannot be encoded in binary v1')
  }
  return [parts[0], parts[1], parts[2]]
}

function writeSemver(view: DataView, offset: number, version: SemverParts): void {
  view.setUint16(offset, version[0], true)
  view.setUint16(offset + 2, version[1], true)
  view.setUint16(offset + 4, version[2], true)
}

function readSemver(view: DataView, offset: number): string {
  return `${view.getUint16(offset, true)}.${view.getUint16(offset + 2, true)}.${view.getUint16(offset + 4, true)}`
}
