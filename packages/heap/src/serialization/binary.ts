import {
  type ElementCodec,
  type WireFailureFactories,
  WireInvalidInputError,
  assertDecodeBudget,
  decodeElements,
  deserializeEnvelope,
  encodeElements,
  serializeEnvelope,
  isElementCodec,
  requireSection,
} from '@knotkit/wire'
import { safeString } from '@knotkit/errors'
import { type BinaryHeapKind, restoreBinaryHeap } from '../binary-heap'
import { HeapInvalidInputError, HeapParseError } from '../errors'
import { type Heap, type KHeapKind, restoreKHeap } from '../k-heap'
import type { Order } from '../order'
import {
  type BinaryPriorityQueueKind,
  type KPriorityQueueKind,
  type PQEntry,
  type PriorityQueue,
  restoreBinaryPriorityQueue,
  restoreKPriorityQueue,
} from '../priority-queue'
import { HEAP_PACKAGE_VERSION } from '../version'
import { assertSerializedEntryInvariant, assertSerializedHeapInvariant, isSafeArity } from './families/support'
import { captureHeap, capturePriorityQueue } from './support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x48, 0x50)
const PAYLOAD_VERSION = 1
const HEADER_BYTES = 32
const NODES_SECTION = 1
const KEYS_SECTION = 2
const VALUES_SECTION = 3
const PRODUCER_VERSION = HEAP_PACKAGE_VERSION.split('.').map(Number) as [number, number, number]

type HeapArtifactKind = BinaryHeapKind | KHeapKind | BinaryPriorityQueueKind | KPriorityQueueKind

/** Maximum number of nodes or entries staged by a heap binary decoder. */
export const HEAP_MAX_DECODE_ELEMENTS = 1_000_000

/** Options shared by heap and priority-queue binary serialization. */
export interface SerializeHeapOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

/** Runtime inputs for decoding a heap's generic node run. */
export interface DeserializeHeapOptions<A> {
  /** Codec matching the one used to serialize the node run. */
  readonly codec: ElementCodec<A>
  /** Optional validation applied to every decoded node. */
  readonly isElement?: (value: unknown) => value is A
}

/** Runtime inputs for decoding a priority queue's parallel key and value runs. */
export interface DeserializePriorityQueueOptions<K, V> {
  /** Codec matching the one used to serialize keys. */
  readonly keyCodec: ElementCodec<K>
  /** Codec matching the one used to serialize values. */
  readonly valueCodec: ElementCodec<V>
  /** Optional validation applied to every decoded key. */
  readonly isKey?: (value: unknown) => value is K
  /** Optional validation applied to every decoded value. */
  readonly isValue?: (value: unknown) => value is V
}

const wireFailures = {
  'invalid-magic': (detail) => new HeapParseError('INVALID_MAGIC', detail),
  'unsupported-envelope-version': (detail) => new HeapParseError('UNSUPPORTED_ENVELOPE_VERSION', detail),
  'unsupported-payload-version': (detail) => new HeapParseError('UNSUPPORTED_PAYLOAD_VERSION', detail),
  'invalid-section-geometry': (detail) => new HeapParseError('INVALID_SECTION_GEOMETRY', detail),
  'nonzero-padding': (detail) => new HeapParseError('NONZERO_PADDING', detail),
  'misaligned-section': (detail) => new HeapParseError('MISALIGNED_SECTION', detail),
  'truncated-payload': (detail) => new HeapParseError('TRUNCATED_PAYLOAD', detail),
  'invalid-codec-result': (detail) => new HeapParseError('INVALID_CODEC_RESULT', detail),
  'decode-budget-exceeded': (detail) => new HeapParseError('DECODE_BUDGET_EXCEEDED', detail),
  'unstable-buffer': (detail) => new HeapParseError('UNSTABLE_BUFFER', detail),
  'wrong-format': (detail) => new HeapParseError('WRONG_FORMAT', detail),
  'integrity-mismatch': (detail) => new HeapParseError('INTEGRITY_MISMATCH', detail),
} satisfies WireFailureFactories<HeapParseError>

/**
 * Serialize a heap's exact internal node order into canonical binary bytes.
 * The caller-supplied order remains outside the artifact.
 *
 * @throws {HeapInvalidInputError} With `FOREIGN_STRUCTURE`,
 * `MISSING_ELEMENT_CODEC`, `INVALID_CODEC_RESULT`, `NON_INJECTIVE_CODEC`, or
 * `SERIALIZATION_LIMIT_EXCEEDED` when the input cannot be represented.
 */
export function serializeHeap<A>(heap: Heap<A>, codec: ElementCodec<A>, options?: SerializeHeapOptions): Uint8Array {
  requireSerializeCodec(codec, 'heap nodes')
  const captured = captureHeap(heap)
  assertSerializeCount(captured.nodes.length)

  return mapSerializationError(() =>
    serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(captured.kind, captured.arity, captured.nodes.length),
      sections: [{ tag: NODES_SECTION, bytes: encodeInjectiveElements(captured.nodes, codec, 'heap nodes') }],
      integrity: options?.integrity,
    }),
  )
}

/**
 * Restore a heap from canonical binary bytes after staging and validating
 * every node. The supplied order must match the order used at construction.
 *
 * @throws {HeapParseError} For malformed bytes, unsupported versions,
 * missing codecs, invalid codec results, invalid arity, heap-invariant
 * violations, or decode-budget violations.
 */
export function deserializeHeap<A>(value: unknown, order: Order<A>, options: DeserializeHeapOptions<A>): Heap<A>
export function deserializeHeap<A>(value: unknown, order: Order<A>, options?: DeserializeHeapOptions<A>): Heap<A> {
  const artifact = decodeArtifact(value)
  if (!isHeapKind(artifact.header.kind)) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'A priority-queue artifact cannot be decoded as a heap')
  }
  const codec = requireDecodeCodec(options?.codec, 'heap nodes')
  const nodesSection = requireSection(
    artifact.sections,
    NODES_SECTION,
    wireFailures,
    'Heap binary must carry exactly one nodes section',
  )
  rejectSection(artifact.sections, KEYS_SECTION, 'A heap artifact cannot carry a key section')
  rejectSection(artifact.sections, VALUES_SECTION, 'A heap artifact cannot carry a value section')
  const nodes = decodeElements(nodesSection, artifact.header.count, codec, wireFailures, options?.isElement)

  assertSerializedHeapInvariant(artifact.header.kind, artifact.header.arity, order, nodes)
  switch (artifact.header.kind) {
    case 'binary-min':
    case 'binary-max':
      return restoreBinaryHeap(artifact.header.kind, order, nodes)
    case 'k-min':
    case 'k-max':
      return restoreKHeap(artifact.header.kind, artifact.header.arity, order, nodes)
  }
}

/**
 * Serialize a priority queue into parallel key and value runs in exact
 * internal entry order. The key order remains outside the artifact.
 *
 * @throws {HeapInvalidInputError} With `FOREIGN_STRUCTURE`,
 * `MISSING_ELEMENT_CODEC`, `INVALID_CODEC_RESULT`, `NON_INJECTIVE_CODEC`, or
 * `SERIALIZATION_LIMIT_EXCEEDED` when the input cannot be represented.
 */
export function serializePriorityQueue<K, V>(
  queue: PriorityQueue<K, V>,
  keyCodec: ElementCodec<K>,
  valueCodec: ElementCodec<V>,
  options?: SerializeHeapOptions,
): Uint8Array {
  requireSerializeCodec(keyCodec, 'priority-queue keys')
  requireSerializeCodec(valueCodec, 'priority-queue values')
  const captured = capturePriorityQueue(queue)
  assertSerializeCount(captured.keys.length)

  return mapSerializationError(() =>
    serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(captured.kind, captured.arity, captured.keys.length),
      sections: [
        { tag: KEYS_SECTION, bytes: encodeInjectiveElements(captured.keys, keyCodec, 'priority-queue keys') },
        { tag: VALUES_SECTION, bytes: encodeInjectiveElements(captured.values, valueCodec, 'priority-queue values') },
      ],
      integrity: options?.integrity,
    }),
  )
}

/**
 * Restore a priority queue from canonical binary bytes after staging both
 * runs, rejecting duplicate decoded values, and validating key order.
 *
 * @throws {HeapParseError} For malformed bytes, unsupported versions,
 * missing codecs, invalid codec results, duplicate values, invalid arity,
 * heap-invariant violations, or decode-budget violations.
 */
export function deserializePriorityQueue<K, V>(
  value: unknown,
  keyOrder: Order<K>,
  options: DeserializePriorityQueueOptions<K, V>,
): PriorityQueue<K, V>
export function deserializePriorityQueue<K, V>(
  value: unknown,
  keyOrder: Order<K>,
  options?: DeserializePriorityQueueOptions<K, V>,
): PriorityQueue<K, V> {
  const artifact = decodeArtifact(value)
  if (!isPriorityQueueKind(artifact.header.kind)) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'A heap artifact cannot be decoded as a priority queue')
  }
  const keyCodec = requireDecodeCodec(options?.keyCodec, 'priority-queue keys')
  const valueCodec = requireDecodeCodec(options?.valueCodec, 'priority-queue values')
  rejectSection(artifact.sections, NODES_SECTION, 'A priority-queue artifact cannot carry a node section')
  const keys = decodeElements(
    requireSection(artifact.sections, KEYS_SECTION, wireFailures, 'Heap binary must carry exactly one keys section'),
    artifact.header.count,
    keyCodec,
    wireFailures,
    options?.isKey,
  )
  const values = decodeElements(
    requireSection(
      artifact.sections,
      VALUES_SECTION,
      wireFailures,
      'Heap binary must carry exactly one values section',
    ),
    artifact.header.count,
    valueCodec,
    wireFailures,
    options?.isValue,
  )
  validateUniqueValues(values)
  assertSerializedEntryInvariant(artifact.header.kind, artifact.header.arity, keyOrder, keys)
  const entries: PQEntry<K, V>[] = keys.map((key, index) => ({ key, value: values[index] }))

  switch (artifact.header.kind) {
    case 'binary-priority-queue-min':
    case 'binary-priority-queue-max':
      return restoreBinaryPriorityQueue(artifact.header.kind, keyOrder, entries)
    case 'k-priority-queue-min':
    case 'k-priority-queue-max':
      return restoreKPriorityQueue(artifact.header.kind, artifact.header.arity, keyOrder, entries)
  }
}

interface DecodedHeader {
  readonly kind: HeapArtifactKind
  readonly count: number
  readonly arity: number
}

interface DecodedArtifact {
  readonly header: DecodedHeader
  readonly sections: readonly { readonly tag: number; readonly bytes: Uint8Array }[]
}

function decodeArtifact(value: unknown): DecodedArtifact {
  if (!(value instanceof Uint8Array)) {
    if (isJsonProjection(value)) {
      throw new HeapParseError(
        'WRONG_FORMAT',
        'Canonical heap deserializers accept Uint8Array artifacts; use the Json deserializers for object projections',
      )
    }
    throw new HeapParseError('INVALID_SHAPE', 'Heap binary input must be a Uint8Array')
  }

  const envelope = deserializeEnvelope(value, MAGIC, wireFailures, {
    retainSection: (tag) => tag === NODES_SECTION || tag === KEYS_SECTION || tag === VALUES_SECTION,
  })
  if (envelope.payloadVersion !== PAYLOAD_VERSION) {
    throw wireFailures['unsupported-payload-version'](
      `Unsupported heap binary payload version: ${envelope.payloadVersion}`,
    )
  }
  const header = decodeHeader(envelope.packageHeader)
  assertDecodeBudget(header.count, HEAP_MAX_DECODE_ELEMENTS, wireFailures)
  return { header, sections: envelope.sections }
}

function encodeHeader(kind: HeapArtifactKind, arity: number, count: number): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, kindTag(kind))
  view.setUint32(4, count, true)
  view.setFloat64(8, arity, true)
  view.setUint16(16, PRODUCER_VERSION[0], true)
  view.setUint16(18, PRODUCER_VERSION[1], true)
  view.setUint16(20, PRODUCER_VERSION[2], true)
  return bytes
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary package header length is invalid')
  }
  for (const index of [1, 2, 3, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]) {
    if (bytes[index] !== 0) {
      throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary reserved header bytes must be zero')
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const kind = kindFromTag(view.getUint8(0))
  if (kind === undefined) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary kind tag is invalid')
  }
  const arity = view.getFloat64(8, true)
  if (isHeapKind(kind) && (kind === 'k-min' || kind === 'k-max') && !isSafeArity(arity)) {
    throw new HeapParseError('INVALID_ARITY', 'Heap binary k-ary arity must be a safe integer of at least 2')
  }
  if (
    isPriorityQueueKind(kind) &&
    (kind === 'k-priority-queue-min' || kind === 'k-priority-queue-max') &&
    !isSafeArity(arity)
  ) {
    throw new HeapParseError(
      'INVALID_ARITY',
      'Heap binary k-ary priority-queue arity must be a safe integer of at least 2',
    )
  }
  if ((kind.startsWith('binary-') && arity !== 2) || !Number.isSafeInteger(view.getUint32(4, true))) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary count or binary arity is invalid')
  }
  return { kind, count: view.getUint32(4, true), arity }
}

function rejectSection(sections: readonly { readonly tag: number }[], tag: number, detail: string): void {
  if (sections.some((section) => section.tag === tag)) {
    throw new HeapParseError('INVALID_SECTION_GEOMETRY', detail)
  }
}

function requireSerializeCodec<A>(
  codec: ElementCodec<A> | undefined,
  values: string,
): asserts codec is ElementCodec<A> {
  if (!isElementCodec(codec)) {
    throw new HeapInvalidInputError('MISSING_ELEMENT_CODEC', `Binary ${values} require an element codec`)
  }
}

function requireDecodeCodec<A>(codec: ElementCodec<A> | undefined, values: string): ElementCodec<A> {
  if (!isElementCodec(codec)) {
    throw new HeapParseError('MISSING_ELEMENT_CODEC', `Binary ${values} require the matching element codec`)
  }
  return codec
}

function assertSerializeCount(count: number): void {
  if (count > HEAP_MAX_DECODE_ELEMENTS) {
    throw new HeapInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      `Binary heaps cannot contain more than ${HEAP_MAX_DECODE_ELEMENTS} nodes or entries`,
    )
  }
}

function encodeInjectiveElements<A>(values: readonly A[], codec: ElementCodec<A>, description: string): Uint8Array {
  const valueByEncoding = new Map<string, A>()
  const checkedCodec: ElementCodec<A> = {
    encode: (value) => {
      let bytes: unknown
      try {
        bytes = codec.encode(value)
      } catch (error) {
        throw new HeapInvalidInputError('INVALID_CODEC_RESULT', `The ${description} codec failed: ${safeString(error)}`)
      }
      if (!(bytes instanceof Uint8Array)) {
        throw new HeapInvalidInputError('INVALID_CODEC_RESULT', `The ${description} codec must return Uint8Array bytes`)
      }
      if (bytes.byteLength === 0) {
        throw new HeapInvalidInputError(
          'NON_INJECTIVE_CODEC',
          `The ${description} codec must emit bytes for every value`,
        )
      }
      const key = byteKey(bytes)
      if (valueByEncoding.has(key) && !sameValueZero(valueByEncoding.get(key), value)) {
        throw new HeapInvalidInputError(
          'NON_INJECTIVE_CODEC',
          `The ${description} codec emitted identical bytes for distinct values`,
        )
      }
      valueByEncoding.set(key, value)
      return bytes
    },
    decode: codec.decode,
  }
  return encodeElements(values, checkedCodec)
}

function mapSerializationError(write: () => Uint8Array): Uint8Array {
  try {
    return write()
  } catch (error) {
    if (error instanceof WireInvalidInputError) {
      throw new HeapInvalidInputError('SERIALIZATION_LIMIT_EXCEEDED', error.message)
    }
    throw error
  }
}

function validateUniqueValues<V>(values: readonly V[]): void {
  const seen = new Set<V>()
  for (let index = 0; index < values.length; index += 1) {
    if (seen.has(values[index])) {
      throw new HeapParseError(
        'DUPLICATE_VALUE',
        `Decoded priority queue contains a duplicate value at entry index ${index}`,
      )
    }
    seen.add(values[index])
  }
}

function byteKey(bytes: Uint8Array): string {
  let key = ''
  for (const byte of bytes) key += byte.toString(16).padStart(2, '0')
  return key
}

function sameValueZero(left: unknown, right: unknown): boolean {
  return left === right || (left !== left && right !== right)
}

function isHeapKind(kind: HeapArtifactKind): kind is BinaryHeapKind | KHeapKind {
  return kind === 'binary-min' || kind === 'binary-max' || kind === 'k-min' || kind === 'k-max'
}

function isPriorityQueueKind(kind: HeapArtifactKind): kind is BinaryPriorityQueueKind | KPriorityQueueKind {
  return (
    kind === 'binary-priority-queue-min' ||
    kind === 'binary-priority-queue-max' ||
    kind === 'k-priority-queue-min' ||
    kind === 'k-priority-queue-max'
  )
}

function kindTag(kind: HeapArtifactKind): number {
  switch (kind) {
    case 'binary-min':
      return 1
    case 'binary-max':
      return 2
    case 'k-min':
      return 3
    case 'k-max':
      return 4
    case 'binary-priority-queue-min':
      return 5
    case 'binary-priority-queue-max':
      return 6
    case 'k-priority-queue-min':
      return 7
    case 'k-priority-queue-max':
      return 8
  }
}

function kindFromTag(tag: number): HeapArtifactKind | undefined {
  if (tag === 1) return 'binary-min'
  if (tag === 2) return 'binary-max'
  if (tag === 3) return 'k-min'
  if (tag === 4) return 'k-max'
  if (tag === 5) return 'binary-priority-queue-min'
  if (tag === 6) return 'binary-priority-queue-max'
  if (tag === 7) return 'k-priority-queue-min'
  if (tag === 8) return 'k-priority-queue-max'
  return undefined
}

function isJsonProjection(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'schemaVersion' in value
}
