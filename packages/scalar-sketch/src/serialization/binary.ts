import { type WireSerializationCodeMap, artifactFormat, readSemver, requireSection, writeSemver } from 'knotkit/wire'
import {
  type ScalarSketchInvalidInputErrorCode,
  ScalarSketchInvalidInputError,
  ScalarSketchParseError,
} from '../errors'
import type { ScalarKind, SketchKind } from '../internal/compatibility'
import type { ScalarSketch } from '../scalar-sketch'
import { SCALAR_SKETCH_WIRE_VERSION } from '../version'
import {
  parseCountMinBinaryState,
  restoreCountMin,
  serializeCountMinBinaryState,
  writeCountMinBinaryMetadata,
} from './families/count-min-sketch'
import {
  parseHyperLogLogBinaryState,
  restoreHyperLogLog,
  serializeHyperLogLogBinaryState,
  writeHyperLogLogBinaryMetadata,
} from './families/hyperloglog'
import {
  parseMinHashBinaryState,
  restoreMinHash,
  serializeMinHashBinaryState,
  writeMinHashBinaryMetadata,
} from './families/minhash'
import {
  parseBloomBinaryState,
  restoreBloom,
  serializeBloomBinaryState,
  writeBloomBinaryMetadata,
} from './families/split-block-bloom-filter'
import { requireEnvelopeProvenance } from './provenance'
import type { EnvelopeProvenance } from './provenance'
import { CURRENT_PRODUCER_VERSION, assertFamilySchedule, captureScalarSketchState } from './support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x53, 0x43)
const HEADER_BYTES = 40
const FAMILY_METADATA_OFFSET = 32
const STATE_SECTION = 1

const KIND_TAGS: Readonly<Record<SketchKind, number>> = Object.freeze({
  'split-block-bloom-filter': 1,
  hyperloglog: 2,
  'count-min-sketch': 3,
  minhash: 4,
})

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

// A sketch's sections hold fixed-width state with no element codec and no string table, so every wire
// caller-contract failure is the one the envelope raises: state too large to frame.
const serializationCodes: WireSerializationCodeMap<ScalarSketchInvalidInputErrorCode> = {
  INVALID_ARGUMENT: 'STATE_TOO_LARGE',
  INVALID_STRING: 'STATE_TOO_LARGE',
  INVALID_CODEC_RESULT: 'STATE_TOO_LARGE',
  NON_INJECTIVE_CODEC: 'STATE_TOO_LARGE',
}

const FORMAT = artifactFormat({
  name: 'scalar-sketch',
  magic: MAGIC,
  payloadVersion: SCALAR_SKETCH_WIRE_VERSION,
  kindTags: KIND_TAGS,
  sectionTags: [STATE_SECTION],
  wrongFormatHint: 'use deserializeScalarSketchJson for JSON projections',
  parseError: (code, detail) => new ScalarSketchParseError(code, detail),
  serializationCodes,
  invalidInputError: (code, detail) => new ScalarSketchInvalidInputError(code, detail),
})

const wireFailures = FORMAT.failures

/**
 * Serialize exact scalar-sketch state into canonical binary bytes.
 *
 * @throws {ScalarSketchInvalidInputError} With `FOREIGN_STRUCTURE`,
 * `WRONG_FAMILY`, or `STATE_TOO_LARGE` when the value cannot be serialized.
 */
export function serializeScalarSketch(sketch: ScalarSketch, options?: SerializeScalarSketchOptions): Uint8Array {
  const captured = captureScalarSketchState(sketch)

  return FORMAT.serialize(() => {
    const packageHeader = new Uint8Array(HEADER_BYTES)
    const header = new DataView(packageHeader.buffer)

    writeCommonHeader(header, captured.identity)
    return { packageHeader, sections: [{ tag: STATE_SECTION, bytes: encodeFamilyPayload(header, captured) }] }
  }, options)
}

/**
 * Deserialize exact state from untrusted canonical binary bytes.
 * Shared envelope geometry, family dimensions, and state invariants are checked
 * before mutable typed state is allocated.
 *
 * @throws {ScalarSketchParseError} For malformed envelopes, unsupported
 * scalar-sketch versions, unknown discriminants, or invalid family state.
 * @throws {HashParseError} From `knotkit/hash` for invalid hash identities.
 */
export function deserializeScalarSketch(value: unknown): ScalarSketch {
  const { packageHeader, sections } = FORMAT.deserialize(value)
  const header = decodeHeader(packageHeader)
  const state = requireSection(
    sections,
    STATE_SECTION,
    wireFailures,
    'Scalar-sketch binary must carry exactly one state section',
  )

  switch (header.kind) {
    case 'split-block-bloom-filter':
      return restoreBloom(
        parseBloomBinaryState(state, header.metadata1, header.metadata2, header.scalarKind, header.provenance),
      )
    case 'hyperloglog':
      return restoreHyperLogLog(
        parseHyperLogLogBinaryState(state, header.metadata1, header.metadata2, header.scalarKind, header.provenance),
      )
    case 'count-min-sketch':
      return restoreCountMin(
        parseCountMinBinaryState(state, header.metadata1, header.metadata2, header.scalarKind, header.provenance),
      )
    case 'minhash':
      return restoreMinHash(
        parseMinHashBinaryState(state, header.metadata1, header.metadata2, header.scalarKind, header.provenance),
      )
  }
}

type CapturedState = ReturnType<typeof captureScalarSketchState>

function writeCommonHeader(view: DataView, identity: CapturedState['identity']): void {
  view.setUint8(0, FORMAT.kindTag(identity.kind))
  view.setUint8(1, scalarKindTag(identity.scalarKind))
  view.setUint8(2, 1)
  view.setUint8(3, scheduleTag(identity.seedSchedule.kind))
  view.setUint8(4, identity.seedSchedule.version)
  writeSemver(view, 8, CURRENT_PRODUCER_VERSION)
  writeSemver(view, 14, identity.hash.version)
  view.setBigUint64(24, identity.hash.seed, true)
}

function encodeFamilyPayload(header: DataView, state: CapturedState): Uint8Array {
  switch (state.kind) {
    case 'split-block-bloom-filter':
      writeBloomBinaryMetadata(header, FAMILY_METADATA_OFFSET, state)
      return serializeBloomBinaryState(state)
    case 'hyperloglog':
      writeHyperLogLogBinaryMetadata(header, FAMILY_METADATA_OFFSET, state)
      return serializeHyperLogLogBinaryState(state)
    case 'count-min-sketch':
      writeCountMinBinaryMetadata(header, FAMILY_METADATA_OFFSET, state.identity.config)
      return serializeCountMinBinaryState(state)
    case 'minhash':
      writeMinHashBinaryMetadata(header, FAMILY_METADATA_OFFSET, state)
      return serializeMinHashBinaryState(state)
  }
}

interface DecodedHeader {
  readonly kind: SketchKind
  readonly scalarKind: ScalarKind
  readonly metadata1: number
  readonly metadata2: number
  readonly provenance: EnvelopeProvenance
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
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

  const kind = FORMAT.kindOf(view.getUint8(0))
  const scalarKind = scalarKindFromTag(view.getUint8(1))
  const producerVersion = readSemver(view, 8)
  const hashVersion = readSemver(view, 14)
  const hashTag = view.getUint8(2)
  const scheduleKind = scheduleKindFromTag(view.getUint8(3))
  const provenance = requireEnvelopeProvenance({
    wireVersion: SCALAR_SKETCH_WIRE_VERSION,
    producerVersion,
    hashIdentity: {
      kind: hashTag === 1 ? 'xxh64' : `unknown-${hashTag}`,
      version: hashVersion,
      seed: view.getBigUint64(24, true).toString(),
    },
    seedSchedule: { kind: scheduleKind, version: view.getUint8(4) },
  })

  assertFamilySchedule(kind, provenance.seedSchedule)

  return {
    kind,
    scalarKind,
    metadata1: view.getUint32(FAMILY_METADATA_OFFSET, true),
    metadata2: view.getUint32(FAMILY_METADATA_OFFSET + Uint32Array.BYTES_PER_ELEMENT, true),
    provenance,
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

function scalarKindFromTag(tag: number): ScalarKind {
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
      throw new ScalarSketchParseError('UNKNOWN_SCALAR_KIND', 'Scalar-sketch envelope names an unknown scalar kind')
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
