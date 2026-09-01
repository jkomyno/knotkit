import { type WireFailureFactories, decodeEnvelope, encodeEnvelope, readUint32ViewOrCopy } from '@knotkit/wire'
import { ScalarSketchParseError } from '../errors'
import type { ScalarKind, SketchKind } from '../internal/compatibility'
import { SCALAR_SKETCH_WIRE_VERSION } from '../version'
import type { ScalarSketch } from './support'
import {
  CURRENT_PRODUCER_VERSION,
  assertFamilySchedule,
  captureScalarSketchState,
  makeIdentity,
  requireScalarKind,
  requireSketchKind,
  restoreScalarSketchState,
  validateBloomDimensions,
  validateBloomState,
  validateCountMinDimensions,
  validateCountMinState,
  validateHyperLogLogDimensions,
  validateHyperLogLogState,
  validateMinHashDimensions,
  validateMinHashState,
  validateTransition,
} from './support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x53, 0x43)
const HEADER_BYTES = 40
const STATE_SECTION = 1
const HYPERLOGLOG_BIT_LAYOUT_TAG = 1

/*
 * Canonical scalar-sketch package header (40 bytes). The shared envelope
 * carries magic, envelope version, payload version, and section geometry.
 *
 *  0 1 2 3 4       8             14            20            24
 * +---------+-------+--------------+--------------+-------------+
 * | k s h q Q | pad | producer ver | hash version | reserved    |
 * +---------+-------+--------------+--------------+-------------+
 * 24                         32          36          40
 * +---------------------------+-----------+-----------+
 * | unsigned XXH64 seed (u64) | metadata1 | metadata2 |
 * +---------------------------+-----------+-----------+
 *
 * k=sketch kind, s=scalar kind, h=hash kind, q=seed-schedule kind,
 * Q=seed-schedule version. SemVer values use three little-endian u16 fields.
 * Family state occupies the required section tagged 1.
 */

/** Options for canonical binary serialization. */
export interface SerializeScalarSketchOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

const wireFailures = {
  'invalid-magic': (detail) => new ScalarSketchParseError('INVALID_MAGIC', detail),
  'unsupported-envelope-version': (detail) => new ScalarSketchParseError('UNSUPPORTED_ENVELOPE_VERSION', detail),
  'unsupported-payload-version': (detail) => new ScalarSketchParseError('UNSUPPORTED_PAYLOAD_VERSION', detail),
  'invalid-section-geometry': (detail) => new ScalarSketchParseError('INVALID_SECTION_GEOMETRY', detail),
  'nonzero-padding': (detail) => new ScalarSketchParseError('NONZERO_PADDING', detail),
  'misaligned-section': (detail) => new ScalarSketchParseError('MISALIGNED_SECTION', detail),
  'truncated-payload': (detail) => new ScalarSketchParseError('TRUNCATED_PAYLOAD', detail),
  'invalid-codec-result': (detail) => new ScalarSketchParseError('INVALID_CODEC_RESULT', detail),
  'decode-budget-exceeded': (detail) => new ScalarSketchParseError('DECODE_BUDGET_EXCEEDED', detail),
  'unstable-buffer': (detail) => new ScalarSketchParseError('UNSTABLE_BUFFER', detail),
  'wrong-format': (detail) => new ScalarSketchParseError('WRONG_FORMAT', detail),
  'integrity-mismatch': (detail) => new ScalarSketchParseError('INTEGRITY_MISMATCH', detail),
} satisfies WireFailureFactories<ScalarSketchParseError>

/**
 * Serialize exact scalar-sketch state into canonical envelope-generation v2 bytes.
 *
 * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE` or
 * `WRONG_FAMILY` when the value was not produced by this package.
 */
export function serializeScalarSketch(sketch: ScalarSketch, options?: SerializeScalarSketchOptions): Uint8Array {
  const captured = captureScalarSketchState(sketch)
  return encodeEnvelope({
    magic: MAGIC,
    payloadVersion: SCALAR_SKETCH_WIRE_VERSION,
    packageHeader: encodeHeader(captured),
    sections: [{ tag: STATE_SECTION, bytes: encodeState(captured) }],
    integrity: options?.integrity,
  })
}

/**
 * Deserialize exact state from untrusted canonical envelope-generation v2 bytes.
 * Shared envelope geometry, family dimensions, and state invariants are checked
 * before mutable typed state is allocated.
 *
 * @throws {ScalarSketchParseError} For malformed envelopes, unsupported
 * scalar-sketch versions, unknown discriminants, or invalid family state.
 * @throws {HashParseError} From `@knotkit/hash` for invalid hash identities.
 */
export function deserializeScalarSketch(value: unknown): ScalarSketch {
  if (!(value instanceof Uint8Array)) {
    if (isJsonProjection(value)) {
      throw new ScalarSketchParseError(
        'WRONG_FORMAT',
        'deserializeScalarSketch accepts binary artifacts; use deserializeScalarSketchJson for JSON projections',
      )
    }
    throw new ScalarSketchParseError('INVALID_SHAPE', 'Scalar-sketch binary input must be a Uint8Array')
  }

  const envelope = decodeEnvelope(value, MAGIC, wireFailures)
  if (envelope.payloadVersion !== SCALAR_SKETCH_WIRE_VERSION) {
    throw wireFailures['unsupported-payload-version'](
      `Unsupported scalar-sketch binary payload version: ${envelope.payloadVersion}`,
    )
  }
  const header = decodeHeader(envelope.packageHeader, envelope.payloadVersion)
  const state = requireStateSection(envelope.sections)

  switch (header.kind) {
    case 'split-block-bloom-filter':
      return restoreBloom(state, header.metadata1, header.metadata2, header.scalarKind, header.transition)
    case 'hyperloglog':
      return restoreHyperLogLog(state, header.metadata1, header.metadata2, header.scalarKind, header.transition)
    case 'count-min-sketch':
      return restoreCountMin(state, header.metadata1, header.metadata2, header.scalarKind, header.transition)
    case 'minhash':
      return restoreMinHash(state, header.metadata1, header.metadata2, header.scalarKind, header.transition)
  }
}

type CapturedState = ReturnType<typeof captureScalarSketchState>

function encodeHeader(state: CapturedState): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES)
  const view = new DataView(bytes.buffer)
  const producer = semverParts(CURRENT_PRODUCER_VERSION)
  const hashVersion = semverParts(state.identity.hash.version)

  view.setUint8(0, sketchKindTag(state.identity.kind))
  view.setUint8(1, scalarKindTag(state.identity.scalarKind))
  view.setUint8(2, 1)
  view.setUint8(3, scheduleTag(state.identity.seedSchedule.kind))
  view.setUint8(4, state.identity.seedSchedule.version)
  writeSemver(view, 8, producer)
  writeSemver(view, 14, hashVersion)
  view.setBigUint64(24, state.identity.hash.seed, true)

  switch (state.kind) {
    case 'split-block-bloom-filter':
      view.setUint32(32, state.identity.config.blockCount, true)
      break
    case 'hyperloglog':
      view.setUint32(32, state.identity.config.precision, true)
      view.setUint32(36, HYPERLOGLOG_BIT_LAYOUT_TAG, true)
      break
    case 'count-min-sketch':
      view.setUint32(32, state.identity.config.width, true)
      view.setUint32(36, state.identity.config.depth | (state.identity.config.counterBits << 8), true)
      break
    case 'minhash':
      view.setUint32(32, state.identity.config.signatureSize, true)
      view.setUint32(36, state.observed ? 1 : 0, true)
      break
  }
  return bytes
}

function encodeState(state: CapturedState): Uint8Array {
  switch (state.kind) {
    case 'split-block-bloom-filter': {
      const bytes = new Uint8Array(8 + state.words.byteLength)
      const view = new DataView(bytes.buffer)
      view.setBigUint64(0, state.updateCount, true)
      writeUint32Values(view, 8, state.words)
      return bytes
    }
    case 'hyperloglog':
      return state.registers.slice()
    case 'count-min-sketch': {
      const bytes = new Uint8Array(4 + state.counters.byteLength)
      const view = new DataView(bytes.buffer)
      view.setUint32(0, state.totalWeight, true)
      writeUint32Values(view, 4, state.counters)
      return bytes
    }
    case 'minhash': {
      const bytes = new Uint8Array(state.signatureWords.byteLength)
      writeUint32Values(new DataView(bytes.buffer), 0, state.signatureWords)
      return bytes
    }
  }
}

interface Transition {
  readonly hashIdentity: ReturnType<typeof validateTransition>['hashIdentity']
  readonly seedSchedule: ReturnType<typeof validateTransition>['seedSchedule']
}

interface DecodedHeader {
  readonly kind: SketchKind
  readonly scalarKind: ScalarKind
  readonly metadata1: number
  readonly metadata2: number
  readonly transition: Transition
}

function decodeHeader(bytes: Uint8Array, payloadVersion: number): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new ScalarSketchParseError('INVALID_PACKAGE_HEADER', 'Scalar-sketch binary package header length is invalid')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes[5] !== 0 || bytes[6] !== 0 || bytes[7] !== 0 || view.getUint32(20, true) !== 0) {
    throw new ScalarSketchParseError(
      'INVALID_PACKAGE_HEADER',
      'Scalar-sketch binary reserved header bytes must be zero',
    )
  }

  const kind = requireSketchKind(sketchKindFromTag(view.getUint8(0)))
  const scalarKind = requireScalarKind(scalarKindFromTag(view.getUint8(1)))
  const producerVersion = readSemver(view, 8)
  const hashVersion = readSemver(view, 14)
  const hashTag = view.getUint8(2)
  const scheduleKind = scheduleKindFromTag(view.getUint8(3))
  const transition = validateTransition(
    payloadVersion,
    producerVersion,
    {
      kind: hashTag === 1 ? 'xxh64' : `unknown-${hashTag}`,
      version: hashVersion,
      seed: view.getBigUint64(24, true).toString(),
    },
    { kind: scheduleKind, version: view.getUint8(4) },
  )
  assertFamilySchedule(kind, transition.seedSchedule)

  return {
    kind,
    scalarKind,
    metadata1: view.getUint32(32, true),
    metadata2: view.getUint32(36, true),
    transition,
  }
}

function restoreBloom(
  state: Uint8Array,
  blockCountValue: number,
  reservedMetadata: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (reservedMetadata !== 0) {
    throw new ScalarSketchParseError('INVALID_PACKAGE_HEADER', 'Bloom reserved family metadata must be zero')
  }
  const { blockCount, wordCount } = validateBloomDimensions(blockCountValue)
  assertStateLength(state, BigUint64Array.BYTES_PER_ELEMENT + wordCount * Uint32Array.BYTES_PER_ELEMENT)
  const view = new DataView(state.buffer, state.byteOffset, state.byteLength)
  const updateCount = view.getBigUint64(0, true)
  const wordsView = readUint32ViewOrCopy(state, 8, wordCount)
  validateBloomState(wordsView, updateCount)
  const words = wordsView.slice()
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
  state: Uint8Array,
  precisionValue: number,
  bitLayoutTag: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (bitLayoutTag !== HYPERLOGLOG_BIT_LAYOUT_TAG) {
    throw new ScalarSketchParseError('INVALID_STATE', 'HyperLogLog bit allocation is invalid for v2')
  }
  const { precision, registerCount } = validateHyperLogLogDimensions(precisionValue)
  assertStateLength(state, registerCount)
  validateHyperLogLogState(state, precision)
  const registers = state.slice()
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
  state: Uint8Array,
  widthValue: number,
  packedMetadata: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (packedMetadata >>> 16 !== 0) {
    throw new ScalarSketchParseError('INVALID_PACKAGE_HEADER', 'Count-Min reserved family metadata must be zero')
  }
  const depth = packedMetadata & 0xff
  const counterBits = (packedMetadata >>> 8) & 0xff
  const dimensions = validateCountMinDimensions(widthValue, depth, counterBits)
  assertStateLength(state, 4 + dimensions.counterCount * Uint32Array.BYTES_PER_ELEMENT)
  const totalWeight = new DataView(state.buffer, state.byteOffset, state.byteLength).getUint32(0, true)
  const countersView = readUint32ViewOrCopy(state, 4, dimensions.counterCount)
  validateCountMinState(countersView, dimensions.width, dimensions.depth, totalWeight)
  const counters = countersView.slice()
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
  state: Uint8Array,
  signatureSizeValue: number,
  observedValue: number,
  scalarKind: ScalarKind,
  transition: Transition,
): ScalarSketch {
  if (observedValue !== 0 && observedValue !== 1) {
    throw new ScalarSketchParseError('INVALID_STATE', 'MinHash observed metadata must be zero or one')
  }
  const { signatureSize, wordCount } = validateMinHashDimensions(signatureSizeValue)
  assertStateLength(state, wordCount * Uint32Array.BYTES_PER_ELEMENT)
  const signatureView = readUint32ViewOrCopy(state, 0, wordCount)
  const observed = observedValue === 1
  validateMinHashState(signatureView, observed)
  const signatureWords = signatureView.slice()
  return restoreScalarSketchState({
    kind: 'minhash',
    identity: makeIdentity('minhash', scalarKind, transition.hashIdentity, transition.seedSchedule, { signatureSize }),
    signatureWords,
    observed,
  })
}

function requireStateSection(sections: readonly { readonly tag: number; readonly bytes: Uint8Array }[]): Uint8Array {
  const matching = sections.filter((section) => section.tag === STATE_SECTION)
  if (matching.length !== 1) {
    throw new ScalarSketchParseError(
      'INVALID_SECTION_GEOMETRY',
      'Scalar-sketch binary must carry exactly one state section',
    )
  }
  return matching[0].bytes
}

function assertStateLength(state: Uint8Array, expected: number): void {
  if (state.byteLength !== expected) {
    throw new ScalarSketchParseError('INVALID_SECTION_GEOMETRY', 'Scalar-sketch state section length is invalid')
  }
}

function writeUint32Values(view: DataView, offset: number, values: Uint32Array): void {
  for (let index = 0; index < values.length; index += 1) {
    view.setUint32(offset + index * Uint32Array.BYTES_PER_ELEMENT, values[index], true)
  }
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
  if (tag === 1) return 'single'
  if (tag === 2) return 'splitmix64'
  return `unknown-${tag}`
}

type SemverParts = readonly [major: number, minor: number, patch: number]

function semverParts(version: string): SemverParts {
  const parts = version.split('.').map(Number)
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 0xffff)) {
    throw new ScalarSketchParseError('INVALID_PACKAGE_HEADER', 'Internal package SemVer cannot be encoded in binary v2')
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

function isJsonProjection(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'wireVersion' in value && 'kind' in value
}
