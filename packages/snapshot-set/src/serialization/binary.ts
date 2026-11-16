import {
  type ElementCodec,
  type IntegerWidth,
  type WireSerializationCodeMap,
  assertDecodeBudget,
  chooseIntegerWidth,
  decodeElements,
  deserializeEnvelope,
  encodeInjectiveElements,
  serializeEnvelope,
  isElementCodec,
  mapWireSerializationError,
  readIntegerRun,
  requireSection,
  wireFailureFactories,
  writeIntegerRun,
  writeSemver,
} from '@knotkit/wire'
import { type SnapshotSetInvalidInputErrorCode, SnapshotSetInvalidInputError, SnapshotSetParseError } from '../errors'
import type { SnapshotSet, SnapshotSetKind } from '../snapshot-set'
import { SNAPSHOT_SET_PACKAGE_VERSION } from '../version'
import { captureSnapshotSet, restoreValidatedSnapshotSetState } from './support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x53, 0x53)
const PAYLOAD_VERSION = 1
const HEADER_BYTES = 32
const VALUES_SECTION = 1
const HISTORY_LENGTHS_SECTION = 2
const HISTORY_DELTAS_SECTION = 3
const SNAPSHOTS_SECTION = 4
const PRODUCER_VERSION_OFFSET = 24

/** Maximum number of registered values staged by a snapshot-set decoder. */
export const SNAPSHOT_SET_MAX_DECODE_VALUES = 1_000_000

/** Maximum total toggle entries staged by a snapshot-set decoder. */
export const SNAPSHOT_SET_MAX_DECODE_TOGGLES = 4_000_000

/** Maximum minted snapshot ids staged by a snapshot-set decoder. */
export const SNAPSHOT_SET_MAX_DECODE_SNAPSHOTS = 1_000_000

/** Optional behavior for binary snapshot-set serialization. */
export interface SerializeSnapshotSetOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

/** Runtime inputs needed to decode a snapshot set's generic value run. */
export interface DeserializeSnapshotSetOptions<T> {
  /** Codec matching the one used to serialize values. */
  readonly codec: ElementCodec<T>
  /** Optional validation applied to every decoded value. */
  readonly isValue?: (value: unknown) => value is T
}

const wireFailures = wireFailureFactories((code, detail) => new SnapshotSetParseError(code, detail))

/**
 * Serialize exact snapshot identity, version, value order, and toggle history
 * into canonical binary bytes.
 *
 * @throws {SnapshotSetInvalidInputError} With `MISSING_ELEMENT_CODEC`,
 * `INVALID_CODEC_RESULT`, `NON_INJECTIVE_CODEC`, or
 * `SERIALIZATION_LIMIT_EXCEEDED` when the state cannot be represented safely.
 */
export function serializeSnapshotSet<T>(
  set: SnapshotSet<T>,
  codec: ElementCodec<T>,
  options?: SerializeSnapshotSetOptions,
): Uint8Array {
  requireSerializeCodec(codec)
  const captured = captureSnapshotSet(set)
  const historyCount = captured.history.reduce((count, entries) => count + entries.length, 0)
  assertSerializeCounts(captured.values.length, historyCount, captured.snapshots.length)

  const historyWidth = chooseIntegerWidth(captured.version)
  const maximumHistoryLength = captured.history.reduce((maximum, entries) => Math.max(maximum, entries.length), 0)
  const lengthWidth = chooseIntegerWidth(maximumHistoryLength)
  const historyDeltas = Array.from<number>({ length: historyCount }).fill(0)
  let deltaOffset = 0
  for (const entries of captured.history) {
    let previous = 0
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]
      historyDeltas[deltaOffset + index] = entry - previous
      previous = entry
    }
    deltaOffset += entries.length
  }

  return mapSerializationError(() =>
    serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(
        captured.kind,
        historyWidth,
        lengthWidth,
        captured.values.length,
        historyCount,
        captured.snapshots.length,
        captured.version,
      ),
      sections: [
        { tag: VALUES_SECTION, bytes: encodeInjectiveElements(captured.values, codec) },
        {
          tag: HISTORY_LENGTHS_SECTION,
          bytes: writeIntegerRun(
            captured.history.map((entries) => entries.length),
            lengthWidth,
          ),
        },
        { tag: HISTORY_DELTAS_SECTION, bytes: writeIntegerRun(historyDeltas, historyWidth) },
        { tag: SNAPSHOTS_SECTION, bytes: writeIntegerRun(captured.snapshots, historyWidth) },
      ],
      integrity: options?.integrity,
    }),
  )
}

/**
 * Restore a binary snapshot set after validating all counts, histories,
 * snapshot identities, codec results, and duplicate values in staging data.
 *
 * @throws {SnapshotSetInvalidInputError} With `MISSING_ELEMENT_CODEC` when
 * `options.codec` is absent: supplying the codec is a caller contract, not a
 * property of the bytes.
 * @throws {SnapshotSetParseError} For malformed bytes, unsupported versions,
 * invalid histories, duplicate values, or decode-budget violations.
 */
export function deserializeSnapshotSet<T>(value: unknown, options: DeserializeSnapshotSetOptions<T>): SnapshotSet<T>
export function deserializeSnapshotSet<T>(value: unknown, options?: DeserializeSnapshotSetOptions<T>): SnapshotSet<T> {
  const artifact = decodeArtifact(value)
  const codec = requireDecodeCodec(options?.codec)
  const lengths = readHistoryLengths(artifact)
  const { history, size } = readHistories(artifact, lengths)
  const snapshots = readSnapshots(artifact)
  const values = decodeElements(
    requireSection(
      artifact.sections,
      VALUES_SECTION,
      wireFailures,
      'Snapshot-set binary must carry exactly one values section',
    ),
    artifact.header.valueCount,
    codec,
    wireFailures,
    options?.isValue,
  )
  return restoreValidatedSnapshotSetState({ values, history, snapshots, version: artifact.header.version, size })
}

/** A validated envelope whose header counts fit the decode budgets and agree with each other. */
interface DecodedArtifact {
  readonly header: DecodedHeader
  readonly sections: readonly { readonly tag: number; readonly bytes: Uint8Array }[]
}

function decodeArtifact(value: unknown): DecodedArtifact {
  if (!(value instanceof Uint8Array)) {
    if (isJsonProjection(value)) {
      throw new SnapshotSetParseError(
        'WRONG_FORMAT',
        'deserializeSnapshotSet accepts binary artifacts; use deserializeSnapshotSetJson for object projections',
      )
    }
    throw new SnapshotSetParseError('INVALID_SHAPE', 'Snapshot-set binary input must be a Uint8Array')
  }

  const envelope = deserializeEnvelope(value, MAGIC, wireFailures, {
    retainSection: (tag) =>
      tag === VALUES_SECTION ||
      tag === HISTORY_LENGTHS_SECTION ||
      tag === HISTORY_DELTAS_SECTION ||
      tag === SNAPSHOTS_SECTION,
  })
  if (envelope.payloadVersion !== PAYLOAD_VERSION) {
    throw wireFailures['unsupported-payload-version'](
      `Unsupported snapshot-set binary payload version: ${envelope.payloadVersion}`,
    )
  }
  const header = decodeHeader(envelope.packageHeader)
  assertDecodeBudget(header.valueCount, SNAPSHOT_SET_MAX_DECODE_VALUES, wireFailures)
  assertDecodeBudget(header.historyCount, SNAPSHOT_SET_MAX_DECODE_TOGGLES, wireFailures)
  assertDecodeBudget(header.snapshotCount, SNAPSHOT_SET_MAX_DECODE_SNAPSHOTS, wireFailures)
  if (header.historyCount < header.valueCount || header.historyWidth !== chooseIntegerWidth(header.version)) {
    throw new SnapshotSetParseError('INVALID_PACKAGE_HEADER', 'Snapshot-set binary counts or history width are invalid')
  }
  return { header, sections: envelope.sections }
}

/** Read one history length per value and prove they partition the toggle run at a canonical width. */
function readHistoryLengths(artifact: DecodedArtifact): number[] {
  const { header, sections } = artifact
  const lengths = readIntegerRun(
    requireSection(
      sections,
      HISTORY_LENGTHS_SECTION,
      wireFailures,
      'Snapshot-set binary must carry exactly one history-lengths section',
    ),
    header.lengthWidth,
    header.valueCount,
    wireFailures,
  )
  let historyLengthSum = 0
  let maximumHistoryLength = 0
  for (const length of lengths) {
    if (length === 0 || length > header.historyCount - historyLengthSum) {
      throwHistoryLengthMismatch()
    }
    historyLengthSum += length
    maximumHistoryLength = Math.max(maximumHistoryLength, length)
  }
  if (historyLengthSum !== header.historyCount || header.lengthWidth !== chooseIntegerWidth(maximumHistoryLength)) {
    throwHistoryLengthMismatch()
  }
  return lengths
}

function readHistories(
  artifact: DecodedArtifact,
  lengths: readonly number[],
): { readonly history: number[][]; readonly size: number } {
  const deltas = readIntegerRun(
    requireSection(
      artifact.sections,
      HISTORY_DELTAS_SECTION,
      wireFailures,
      'Snapshot-set binary must carry exactly one history-deltas section',
    ),
    artifact.header.historyWidth,
    artifact.header.historyCount,
    wireFailures,
  )
  return materializeHistories(lengths, deltas, artifact.header.version)
}

function readSnapshots(artifact: DecodedArtifact): number[] {
  const snapshots = readIntegerRun(
    requireSection(
      artifact.sections,
      SNAPSHOTS_SECTION,
      wireFailures,
      'Snapshot-set binary must carry exactly one snapshots section',
    ),
    artifact.header.historyWidth,
    artifact.header.snapshotCount,
    wireFailures,
  )
  assertCanonicalSnapshots(snapshots, artifact.header.version)
  return snapshots
}

function throwHistoryLengthMismatch(): never {
  throw new SnapshotSetParseError(
    'VALUES_HISTORY_LENGTH_MISMATCH',
    'Snapshot-set binary history lengths do not match its value and toggle counts',
  )
}

interface DecodedHeader {
  readonly kind: SnapshotSetKind
  readonly historyWidth: IntegerWidth
  readonly lengthWidth: IntegerWidth
  readonly valueCount: number
  readonly historyCount: number
  readonly snapshotCount: number
  readonly version: number
}

function encodeHeader(
  kind: SnapshotSetKind,
  historyWidth: IntegerWidth,
  lengthWidth: IntegerWidth,
  valueCount: number,
  historyCount: number,
  snapshotCount: number,
  version: number,
): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, kindTag(kind))
  view.setUint8(1, historyWidth)
  view.setUint8(2, lengthWidth)
  view.setUint32(4, valueCount, true)
  view.setUint32(8, historyCount, true)
  view.setUint32(12, snapshotCount, true)
  view.setFloat64(16, version, true)
  writeSemver(view, PRODUCER_VERSION_OFFSET, SNAPSHOT_SET_PACKAGE_VERSION)
  return bytes
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new SnapshotSetParseError('INVALID_PACKAGE_HEADER', 'Snapshot-set binary package header length is invalid')
  }
  if (bytes[3] !== 0 || bytes[30] !== 0 || bytes[31] !== 0) {
    throw new SnapshotSetParseError('INVALID_PACKAGE_HEADER', 'Snapshot-set binary reserved header bytes must be zero')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const kind = kindFromTag(view.getUint8(0))
  const historyWidth = view.getUint8(1)
  const lengthWidth = view.getUint8(2)
  const version = view.getFloat64(16, true)
  if (
    kind === undefined ||
    !isIntegerWidth(historyWidth) ||
    !isIntegerWidth(lengthWidth) ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    version >= Number.MAX_SAFE_INTEGER
  ) {
    throw new SnapshotSetParseError('INVALID_PACKAGE_HEADER', 'Snapshot-set binary header values are invalid')
  }
  return {
    kind,
    historyWidth,
    lengthWidth,
    valueCount: view.getUint32(4, true),
    historyCount: view.getUint32(8, true),
    snapshotCount: view.getUint32(12, true),
    version,
  }
}

/**
 * Expand the delta runs into one toggle list per value, validating every rule
 * `restoreValidatedSnapshotSetState` therefore does not repeat: each list is
 * strictly increasing, stays at or below `version`, and starts strictly after
 * the previous value's first toggle. Returns the lists together with the
 * current size, which is the sum of their parities.
 *
 * The run values arrive from `readIntegerRun` as non-negative safe integers, so
 * a strictly increasing list is exactly a run whose deltas after the first are
 * positive, and an overflow past the safe range can only land above `version`.
 */
function materializeHistories(
  lengths: readonly number[],
  deltas: readonly number[],
  version: number,
): { readonly history: number[][]; readonly size: number } {
  const history = Array.from<number[]>({ length: lengths.length })
  let offset = 0
  let size = 0
  let previousFirstToggle = -1
  for (let index = 0; index < lengths.length; index += 1) {
    const length = lengths[index]
    const entries = Array.from<number>({ length }).fill(0)
    let entry = deltas[offset]
    for (let entryIndex = 0; entryIndex < length; entryIndex += 1) {
      if (entryIndex > 0) {
        const delta = deltas[offset + entryIndex]
        if (delta === 0) {
          throw new SnapshotSetParseError(
            'HISTORY_NOT_STRICTLY_INCREASING',
            `Serialized history for value at index ${index} is not strictly increasing`,
          )
        }
        entry += delta
      }
      if (entry > version) {
        throw new SnapshotSetParseError(
          'HISTORY_EXCEEDS_VERSION',
          `Serialized history for value at index ${index} contains toggle version ${entry}, greater than the serialized version ${version}`,
        )
      }
      entries[entryIndex] = entry
    }
    if (entries[0] <= previousFirstToggle) {
      throw new SnapshotSetParseError(
        'HISTORY_ORDER_VIOLATION',
        `Serialized history for value at index ${index} starts at toggle version ${entries[0]}, which is not greater than the previous value's first toggle version ${previousFirstToggle}`,
      )
    }
    previousFirstToggle = entries[0]
    history[index] = entries
    size += length % 2
    offset += length
  }
  return { history, size }
}

function assertCanonicalSnapshots(snapshots: readonly number[], version: number): void {
  for (let index = 0; index < snapshots.length; index += 1) {
    if (index > 0 && snapshots[index] <= snapshots[index - 1]) {
      throw new SnapshotSetParseError(
        'INVALID_SNAPSHOTS',
        'Snapshot-set binary snapshot identities must be strictly increasing',
      )
    }
    if (snapshots[index] > version) {
      throw new SnapshotSetParseError(
        'SNAPSHOT_EXCEEDS_VERSION',
        `Serialized snapshot at index ${index} has id ${snapshots[index]}, greater than the serialized version ${version}`,
      )
    }
  }
}

function assertSerializeCounts(valueCount: number, historyCount: number, snapshotCount: number): void {
  if (
    valueCount > SNAPSHOT_SET_MAX_DECODE_VALUES ||
    historyCount > SNAPSHOT_SET_MAX_DECODE_TOGGLES ||
    snapshotCount > SNAPSHOT_SET_MAX_DECODE_SNAPSHOTS
  ) {
    throw new SnapshotSetInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      'Snapshot-set state exceeds the binary serialization limits',
    )
  }
}

/**
 * Run one write, translating every `@knotkit/wire` caller-contract failure into
 * this package's own invalid-input code.
 *
 * A snapshot set stores each value once, so the value run is encoded without an
 * `equals` option: two positions sharing an encoding is always a codec that is
 * not injective over the set's values, never a legitimate repeat.
 *
 * @throws {SnapshotSetInvalidInputError} With `INVALID_CODEC_RESULT`,
 * `NON_INJECTIVE_CODEC`, or `SERIALIZATION_LIMIT_EXCEEDED`.
 */
/**
 * Wire rejects a caller contract for four reasons, and each one has a home in
 * this package's closed invalid-input list. Declaring the translation as a
 * record rather than a switch is what makes it exhaustive under the type
 * checker: removing a code from `SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES` fails
 * here.
 */
const serializationCodes: WireSerializationCodeMap<SnapshotSetInvalidInputErrorCode> = {
  INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_STRING: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_CODEC_RESULT: 'INVALID_CODEC_RESULT',
  NON_INJECTIVE_CODEC: 'NON_INJECTIVE_CODEC',
}

function mapSerializationError<T>(write: () => T): T {
  return mapWireSerializationError(
    serializationCodes,
    (code, detail) => new SnapshotSetInvalidInputError(code, detail),
    'snapshot-set artifact',
    write,
  )
}

function requireSerializeCodec<T>(codec: ElementCodec<T> | undefined): asserts codec is ElementCodec<T> {
  if (!isElementCodec(codec)) {
    throw new SnapshotSetInvalidInputError(
      'MISSING_ELEMENT_CODEC',
      'Binary snapshot-set serialization requires an element codec',
    )
  }
}

function requireDecodeCodec<T>(codec: ElementCodec<T> | undefined): ElementCodec<T> {
  if (!isElementCodec(codec)) {
    throw new SnapshotSetInvalidInputError(
      'MISSING_ELEMENT_CODEC',
      'Binary snapshot-set deserialization requires the matching element codec',
    )
  }
  return codec
}

function kindTag(kind: SnapshotSetKind): number {
  return kind === 'version-chain' ? 1 : 0
}

function kindFromTag(tag: number): SnapshotSetKind | undefined {
  return tag === 1 ? 'version-chain' : undefined
}

function isIntegerWidth(value: number): value is IntegerWidth {
  return value === 1 || value === 2 || value === 4 || value === 8
}

function isJsonProjection(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'schemaVersion' in value
}
