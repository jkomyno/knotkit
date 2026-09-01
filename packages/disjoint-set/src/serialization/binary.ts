import {
  type ElementCodec,
  type IntegerWidth,
  type WireFailureFactories,
  WireInvalidInputError,
  assertDecodeBudget,
  chooseIntegerWidth,
  decodeElements,
  deserializeEnvelope,
  encodeElements,
  serializeEnvelope,
  isElementCodec,
  readIntegerRun,
  requireSection,
  writeIntegerRun,
} from '@knotkit/wire'
import { safeString } from '@knotkit/errors'
import type { DisjointSetKind, GrowableDisjointSet, GrowableDisjointSetFactory } from '../disjoint-set'
import { DisjointSetInvalidInputError, DisjointSetParseError } from '../errors'
import type { IndexedDisjointSet } from '../indexed-disjoint-set'
import { indexedDisjointSet } from '../indexed-disjoint-set'
import { GROWABLE_DISJOINT_SET_LAYOUTS } from '../layouts'
import { DISJOINT_SET_PACKAGE_VERSION } from '../version'
import { denseElements, capturePartition, restorePartition } from './support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
const PAYLOAD_VERSION = 1
const HEADER_BYTES = 20
const ELEMENTS_SECTION = 1
const LABELS_SECTION = 2
const PRODUCER_VERSION = DISJOINT_SET_PACKAGE_VERSION.split('.').map(Number) as [number, number, number]

/** Maximum element count a binary decoder stages before constructing a set. */
export const DISJOINT_SET_MAX_DECODE_ELEMENTS = 1_000_000

/** Options shared by indexed and generic binary serialization. */
export interface SerializeDisjointSetOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

/** Runtime inputs needed to decode a generic binary element run. */
export interface DeserializeDisjointSetOptions<T> {
  /** Codec matching the one used to serialize a growable layout. */
  readonly codec?: ElementCodec<T>
  /** Optional validation applied to every decoded codec result. */
  readonly isElement?: (value: unknown) => value is T
  /** Restore into a growable layout other than the artifact's recorded kind. */
  readonly create?: GrowableDisjointSetFactory
}

const wireFailures = {
  'invalid-magic': (detail) => new DisjointSetParseError('INVALID_MAGIC', detail),
  'unsupported-envelope-version': (detail) => new DisjointSetParseError('UNSUPPORTED_ENVELOPE_VERSION', detail),
  'unsupported-payload-version': (detail) => new DisjointSetParseError('UNSUPPORTED_PAYLOAD_VERSION', detail),
  'invalid-section-geometry': (detail) => new DisjointSetParseError('INVALID_SECTION_GEOMETRY', detail),
  'nonzero-padding': (detail) => new DisjointSetParseError('NONZERO_PADDING', detail),
  'misaligned-section': (detail) => new DisjointSetParseError('MISALIGNED_SECTION', detail),
  'truncated-payload': (detail) => new DisjointSetParseError('TRUNCATED_PAYLOAD', detail),
  'invalid-codec-result': (detail) => new DisjointSetParseError('INVALID_CODEC_RESULT', detail),
  'decode-budget-exceeded': (detail) => new DisjointSetParseError('DECODE_BUDGET_EXCEEDED', detail),
  'unstable-buffer': (detail) => new DisjointSetParseError('UNSTABLE_BUFFER', detail),
  'wrong-format': (detail) => new DisjointSetParseError('WRONG_FORMAT', detail),
  'integrity-mismatch': (detail) => new DisjointSetParseError('INTEGRITY_MISMATCH', detail),
} satisfies WireFailureFactories<DisjointSetParseError>

/**
 * Serialize a partition into canonical binary bytes. Growable layouts require
 * an injective codec; indexed layouts synthesize their dense elements.
 *
 * @throws {DisjointSetInvalidInputError} With `MISSING_ELEMENT_CODEC`,
 * `INVALID_CODEC_RESULT`, `NON_INJECTIVE_CODEC`, or
 * `SERIALIZATION_LIMIT_EXCEEDED` when the input cannot be represented safely.
 */
export function serializeDisjointSet(set: IndexedDisjointSet, options?: SerializeDisjointSetOptions): Uint8Array
export function serializeDisjointSet<T>(
  set: GrowableDisjointSet<T>,
  codec: ElementCodec<T>,
  options?: SerializeDisjointSetOptions,
): Uint8Array
export function serializeDisjointSet<T>(
  set: GrowableDisjointSet<T> | IndexedDisjointSet,
  codecOrOptions?: ElementCodec<T> | SerializeDisjointSetOptions,
  maybeOptions?: SerializeDisjointSetOptions,
): Uint8Array {
  const captured = set.kind === 'indexed' ? capturePartition(set) : capturePartition(set)
  if (captured.elements.length > DISJOINT_SET_MAX_DECODE_ELEMENTS) {
    throw new DisjointSetInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      `Binary disjoint sets cannot contain more than ${DISJOINT_SET_MAX_DECODE_ELEMENTS} elements`,
    )
  }

  const hasCodec = isElementCodec<T>(codecOrOptions)
  const codec = hasCodec ? codecOrOptions : undefined
  const options = hasCodec ? maybeOptions : codecOrOptions
  if (captured.kind !== 'indexed' && codec === undefined) {
    throw new DisjointSetInvalidInputError(
      'MISSING_ELEMENT_CODEC',
      'A growable disjoint set requires an element codec for binary serialization',
    )
  }

  return mapSerializationError(() => {
    const width = chooseIntegerWidth(Math.max(0, captured.setCount - 1))
    const sections =
      captured.kind === 'indexed'
        ? [{ tag: LABELS_SECTION, bytes: writeIntegerRun(captured.labels, width) }]
        : [
            { tag: ELEMENTS_SECTION, bytes: encodeInjectiveElements(captured.elements, codec as ElementCodec<T>) },
            { tag: LABELS_SECTION, bytes: writeIntegerRun(captured.labels, width) },
          ]
    return serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(captured.kind, width, captured.elements.length, captured.setCount),
      sections,
      integrity: options?.integrity,
    })
  })
}

/**
 * Restore a canonical binary partition after validating all geometry, counts,
 * codec results, and duplicate elements into staging arrays.
 *
 * An indexed artifact restored through a growable factory receives the dense
 * numeric elements `0..size - 1`.
 *
 * @throws {DisjointSetParseError} For malformed bytes, unsupported versions,
 * missing codecs, invalid codec results, duplicate elements, or decode-budget
 * violations. Distinguish causes with `error.code`.
 */
export function deserializeDisjointSet<T>(
  value: unknown,
  options: DeserializeDisjointSetOptions<T> & {
    readonly codec: ElementCodec<T>
    readonly create: GrowableDisjointSetFactory
  },
): GrowableDisjointSet<T>
export function deserializeDisjointSet<T>(
  value: unknown,
  options: DeserializeDisjointSetOptions<T> & { readonly codec: ElementCodec<T> },
): GrowableDisjointSet<T> | IndexedDisjointSet
export function deserializeDisjointSet(
  value: unknown,
  options?: DeserializeDisjointSetOptions<number>,
): GrowableDisjointSet<number> | IndexedDisjointSet
export function deserializeDisjointSet<T>(
  value: unknown,
  options?: DeserializeDisjointSetOptions<T>,
): GrowableDisjointSet<T> | GrowableDisjointSet<number> | IndexedDisjointSet {
  if (!(value instanceof Uint8Array)) {
    if (isJsonProjection(value)) {
      throw new DisjointSetParseError(
        'WRONG_FORMAT',
        'deserializeDisjointSet accepts binary artifacts; use deserializeDisjointSetJson for JSON projections',
      )
    }
    throw new DisjointSetParseError('INVALID_SHAPE', 'Disjoint-set binary input must be a Uint8Array')
  }

  const envelope = deserializeEnvelope(value, MAGIC, wireFailures, {
    retainSection: (tag) => tag === ELEMENTS_SECTION || tag === LABELS_SECTION,
  })
  if (envelope.payloadVersion !== PAYLOAD_VERSION) {
    throw wireFailures['unsupported-payload-version'](
      `Unsupported disjoint-set binary payload version: ${envelope.payloadVersion}`,
    )
  }
  const header = decodeHeader(envelope.packageHeader)
  assertDecodeBudget(header.elementCount, DISJOINT_SET_MAX_DECODE_ELEMENTS, wireFailures)

  const labelsSection = requireSection(
    envelope.sections,
    LABELS_SECTION,
    wireFailures,
    'Disjoint-set binary must carry exactly one labels section',
  )
  const expectedWidth = chooseIntegerWidth(Math.max(0, header.setCount - 1))
  if (header.width !== expectedWidth || header.setCount > header.elementCount) {
    throw new DisjointSetParseError('INVALID_PACKAGE_HEADER', 'Disjoint-set binary counts or label width are invalid')
  }
  const labels = readIntegerRun(labelsSection, header.width, header.elementCount, wireFailures)
  validateCanonicalLabels(labels, header.setCount)

  if (header.kind === 'indexed') {
    rejectSection(envelope.sections, ELEMENTS_SECTION, 'indexed disjoint sets cannot carry an element section')
    const elements = denseElements(header.elementCount)
    const set = options?.create?.(elements) ?? indexedDisjointSet(header.elementCount)
    return restorePartition(set, elements, labels)
  }

  const codec = options?.codec
  if (codec === undefined) {
    throw new DisjointSetParseError(
      'MISSING_ELEMENT_CODEC',
      'A growable disjoint-set artifact requires its element codec',
    )
  }
  const elementSection = requireSection(
    envelope.sections,
    ELEMENTS_SECTION,
    wireFailures,
    'Disjoint-set binary must carry exactly one elements section',
  )
  const elements = decodeElements(elementSection, header.elementCount, codec, wireFailures, options?.isElement)
  validateUniqueElements(elements)
  const create = options?.create ?? GROWABLE_DISJOINT_SET_LAYOUTS[header.kind]
  return restorePartition(create(elements), elements, labels)
}

function encodeHeader(kind: DisjointSetKind, width: IntegerWidth, elementCount: number, setCount: number): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, kindTag(kind))
  view.setUint8(1, width)
  view.setUint32(4, elementCount, true)
  view.setUint32(8, setCount, true)
  view.setUint16(12, PRODUCER_VERSION[0], true)
  view.setUint16(14, PRODUCER_VERSION[1], true)
  view.setUint16(16, PRODUCER_VERSION[2], true)
  return bytes
}

interface DecodedHeader {
  readonly kind: DisjointSetKind
  readonly width: IntegerWidth
  readonly elementCount: number
  readonly setCount: number
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new DisjointSetParseError('INVALID_PACKAGE_HEADER', 'Disjoint-set binary package header length is invalid')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint16(2, true) !== 0 || view.getUint16(18, true) !== 0) {
    throw new DisjointSetParseError('INVALID_PACKAGE_HEADER', 'Disjoint-set binary reserved header bytes must be zero')
  }
  const kind = kindFromTag(view.getUint8(0))
  const width = view.getUint8(1)
  if (kind === undefined || !isIntegerWidth(width)) {
    throw new DisjointSetParseError('INVALID_PACKAGE_HEADER', 'Disjoint-set binary kind or integer width is invalid')
  }
  return {
    kind,
    width,
    elementCount: view.getUint32(4, true),
    setCount: view.getUint32(8, true),
  }
}

function rejectSection(sections: readonly { readonly tag: number }[], tag: number, detail: string): void {
  if (sections.some((section) => section.tag === tag)) {
    throw new DisjointSetParseError('INVALID_SECTION_GEOMETRY', detail)
  }
}

function validateCanonicalLabels(labels: readonly number[], setCount: number): void {
  let nextLabel = 0
  for (let index = 0; index < labels.length; index += 1) {
    const label = labels[index]
    if (label > nextLabel || label >= setCount) {
      throw new DisjointSetParseError(
        'INVALID_LABELS',
        `Disjoint-set binary label at index ${index} is not in canonical first-appearance order`,
      )
    }
    if (label === nextLabel) nextLabel += 1
  }
  if (nextLabel !== setCount) {
    throw new DisjointSetParseError('INVALID_LABELS', 'Disjoint-set binary label count does not match its header')
  }
}

function validateUniqueElements<T>(elements: readonly T[]): void {
  const seen = new Set<T>()
  for (let index = 0; index < elements.length; index += 1) {
    if (seen.has(elements[index])) {
      throw new DisjointSetParseError('DUPLICATE_ELEMENT', `Decoded element at index ${index} occurs more than once`)
    }
    seen.add(elements[index])
  }
}

function encodeInjectiveElements<T>(elements: readonly T[], codec: ElementCodec<T>): Uint8Array {
  const encodings = new Set<string>()
  const checkedCodec: ElementCodec<T> = {
    encode: (value) => {
      let bytes: unknown
      try {
        bytes = codec.encode(value)
      } catch (error) {
        throw new DisjointSetInvalidInputError('INVALID_CODEC_RESULT', `The element codec failed: ${safeString(error)}`)
      }
      if (!(bytes instanceof Uint8Array)) {
        throw new DisjointSetInvalidInputError('INVALID_CODEC_RESULT', 'An element codec must return Uint8Array bytes')
      }
      if (bytes.byteLength === 0) {
        throw new DisjointSetInvalidInputError(
          'NON_INJECTIVE_CODEC',
          'An element codec must emit at least one byte per value',
        )
      }
      const key = byteKey(bytes)
      if (encodings.has(key)) {
        throw new DisjointSetInvalidInputError(
          'NON_INJECTIVE_CODEC',
          'An element codec emitted identical bytes for distinct disjoint-set elements',
        )
      }
      encodings.add(key)
      return bytes
    },
    decode: codec.decode,
  }
  return encodeElements(elements, checkedCodec)
}

function mapSerializationError(write: () => Uint8Array): Uint8Array {
  try {
    return write()
  } catch (error) {
    if (error instanceof WireInvalidInputError) {
      throw new DisjointSetInvalidInputError('SERIALIZATION_LIMIT_EXCEEDED', error.message)
    }
    throw error
  }
}

function byteKey(bytes: Uint8Array): string {
  let key = ''
  for (const byte of bytes) key += byte.toString(16).padStart(2, '0')
  return key
}

function kindTag(kind: DisjointSetKind): number {
  switch (kind) {
    case 'indexed':
      return 1
    case 'object':
      return 2
    case 'struct-of-arrays':
      return 3
  }
}

function kindFromTag(tag: number): DisjointSetKind | undefined {
  if (tag === 1) return 'indexed'
  if (tag === 2) return 'object'
  if (tag === 3) return 'struct-of-arrays'
  return undefined
}

function isIntegerWidth(value: number): value is IntegerWidth {
  return value === 1 || value === 2 || value === 4
}

function isJsonProjection(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'schemaVersion' in value
}
