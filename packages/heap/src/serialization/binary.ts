import {
  type ElementCodec,
  type InjectiveElementOptions,
  type WireSerializationCodeMap,
  assertDecodeBudget,
  decodeElements,
  deserializeEnvelope,
  encodeInjectiveElements,
  serializeEnvelope,
  isElementCodec,
  mapWireSerializationError,
  rejectSection,
  requireSection,
  wireFailureFactories,
  writeSemver,
} from '@knotkit/wire'
import { type BinaryHeapKind, restoreBinaryHeap } from '../binary-heap'
import { type HeapInvalidInputErrorCode, HeapInvalidInputError, HeapParseError } from '../errors'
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
const PRODUCER_VERSION_OFFSET = 16

const SEMVER_BYTES = 6

type HeapArtifactKind = BinaryHeapKind | KHeapKind | BinaryPriorityQueueKind | KPriorityQueueKind

/** The wire tag and arity rule the header carries for one artifact kind. */
interface HeapArtifactHeader {
  readonly tag: number
  readonly arity: 2 | 'k'
}

/**
 * The single source of the kind byte and its arity rule. Tags are part of the
 * wire contract, so a value here is never reused or renumbered.
 */
const HEADER_BY_KIND: Readonly<Record<HeapArtifactKind, HeapArtifactHeader>> = Object.freeze({
  'binary-min': { tag: 1, arity: 2 },
  'binary-max': { tag: 2, arity: 2 },
  'k-min': { tag: 3, arity: 'k' },
  'k-max': { tag: 4, arity: 'k' },
  'binary-priority-queue-min': { tag: 5, arity: 2 },
  'binary-priority-queue-max': { tag: 6, arity: 2 },
  'k-priority-queue-min': { tag: 7, arity: 'k' },
  'k-priority-queue-max': { tag: 8, arity: 'k' },
})

const KIND_BY_TAG: ReadonlyMap<number, HeapArtifactKind> = new Map(
  Object.entries(HEADER_BY_KIND).map(([kind, header]) => [header.tag, kind as HeapArtifactKind]),
)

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

const wireFailures = wireFailureFactories((code, detail) => new HeapParseError(code, detail))

/**
 * Serialize a heap's exact internal node order into canonical binary bytes.
 * The caller-supplied order remains outside the artifact.
 *
 * @throws {HeapInvalidInputError} With `FOREIGN_STRUCTURE`,
 * `MISSING_ELEMENT_CODEC`, `INVALID_CODEC_RESULT`, `NON_INJECTIVE_CODEC`, or
 * `SERIALIZATION_LIMIT_EXCEEDED` when the input cannot be represented.
 */
export function serializeHeap<A>(heap: Heap<A>, codec: ElementCodec<A>, options?: SerializeHeapOptions): Uint8Array {
  const nodeCodec = requireElementCodec(codec, 'heap nodes')
  const captured = captureHeap(heap, 'serializeHeap')
  assertSerializeCount(captured.nodes.length)

  const nodes = encodeRun(captured.nodes, nodeCodec, 'heap nodes', { equals: sameValueZero })

  return mapSerializationError('heap artifact', () =>
    serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(captured.kind, captured.arity, captured.nodes.length),
      sections: [{ tag: NODES_SECTION, bytes: nodes }],
      integrity: options?.integrity,
    }),
  )
}

/**
 * Restore a heap from canonical binary bytes after staging and validating
 * every node. The supplied order must match the order used at construction.
 *
 * @throws {HeapInvalidInputError} With `MISSING_ELEMENT_CODEC` when
 * `options.codec` is absent, which is a caller contract rather than a
 * property of the bytes.
 * @throws {HeapParseError} For malformed bytes, unsupported versions,
 * invalid codec results, invalid arity, heap-invariant violations, or
 * decode-budget violations.
 */
export function deserializeHeap<A>(value: unknown, order: Order<A>, options: DeserializeHeapOptions<A>): Heap<A>
export function deserializeHeap<A>(value: unknown, order: Order<A>, options?: DeserializeHeapOptions<A>): Heap<A> {
  const artifact = decodeArtifact(value)
  if (!isHeapKind(artifact.header.kind)) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'A priority-queue artifact cannot be decoded as a heap')
  }
  const nodes = readNodes(artifact, artifact.header.kind, order, options)
  switch (artifact.header.kind) {
    case 'binary-min':
    case 'binary-max':
      return restoreBinaryHeap(artifact.header.kind, order, nodes)
    case 'k-min':
    case 'k-max':
      return restoreKHeap(artifact.header.kind, artifact.header.arity, order, nodes)
  }
}

/** Stage the node run of a heap artifact and prove it satisfies the heap invariant under `order`. */
function readNodes<A>(
  artifact: DecodedArtifact,
  kind: BinaryHeapKind | KHeapKind,
  order: Order<A>,
  options: DeserializeHeapOptions<A> | undefined,
): A[] {
  const codec = requireElementCodec(options?.codec, 'heap nodes')
  const nodesSection = requireSection(
    artifact.sections,
    NODES_SECTION,
    wireFailures,
    'Heap binary must carry exactly one nodes section',
  )
  rejectSection(artifact.sections, KEYS_SECTION, wireFailures, 'A heap artifact cannot carry a key section')
  rejectSection(artifact.sections, VALUES_SECTION, wireFailures, 'A heap artifact cannot carry a value section')
  const nodes = decodeElements(nodesSection, artifact.header.count, codec, wireFailures, options?.isElement)
  assertSerializedHeapInvariant(kind, artifact.header.arity, order, nodes)
  return nodes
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
  const checkedKeyCodec = requireElementCodec(keyCodec, 'priority-queue keys')
  const checkedValueCodec = requireElementCodec(valueCodec, 'priority-queue values')
  const captured = capturePriorityQueue(queue, 'serializePriorityQueue')
  assertSerializeCount(captured.keys.length)

  // Keys may repeat across entries, so equal keys are allowed to share bytes.
  // Values are unique by the priority-queue contract, so every value run must
  // encode to distinct bytes.
  const keys = encodeRun(captured.keys, checkedKeyCodec, 'priority-queue keys', { equals: sameValueZero })
  const values = encodeRun(captured.values, checkedValueCodec, 'priority-queue values')

  return mapSerializationError('priority-queue artifact', () =>
    serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(captured.kind, captured.arity, captured.keys.length),
      sections: [
        { tag: KEYS_SECTION, bytes: keys },
        { tag: VALUES_SECTION, bytes: values },
      ],
      integrity: options?.integrity,
    }),
  )
}

/**
 * Restore a priority queue from canonical binary bytes after staging both
 * runs, rejecting duplicate decoded values, and validating key order.
 *
 * @throws {HeapInvalidInputError} With `MISSING_ELEMENT_CODEC` when
 * `options.keyCodec` or `options.valueCodec` is absent, which is a caller
 * contract rather than a property of the bytes.
 * @throws {HeapParseError} For malformed bytes, unsupported versions,
 * invalid codec results, duplicate values, invalid arity, heap-invariant
 * violations, or decode-budget violations.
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
  const entries = readEntries(artifact, artifact.header.kind, keyOrder, options)
  switch (artifact.header.kind) {
    case 'binary-priority-queue-min':
    case 'binary-priority-queue-max':
      return restoreBinaryPriorityQueue(artifact.header.kind, keyOrder, entries)
    case 'k-priority-queue-min':
    case 'k-priority-queue-max':
      return restoreKPriorityQueue(artifact.header.kind, artifact.header.arity, keyOrder, entries)
  }
}

/**
 * Stage the parallel key and value runs of a priority-queue artifact, reject
 * duplicate values, and prove the keys satisfy the heap invariant under
 * `keyOrder`.
 */
function readEntries<K, V>(
  artifact: DecodedArtifact,
  kind: BinaryPriorityQueueKind | KPriorityQueueKind,
  keyOrder: Order<K>,
  options: DeserializePriorityQueueOptions<K, V> | undefined,
): PQEntry<K, V>[] {
  const keyCodec = requireElementCodec(options?.keyCodec, 'priority-queue keys')
  const valueCodec = requireElementCodec(options?.valueCodec, 'priority-queue values')
  rejectSection(artifact.sections, NODES_SECTION, wireFailures, 'A priority-queue artifact cannot carry a node section')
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
  assertSerializedEntryInvariant(kind, artifact.header.arity, keyOrder, keys)
  return keys.map((key, index) => ({ key, value: values[index] }))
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
  view.setUint8(0, HEADER_BY_KIND[kind].tag)
  view.setUint32(4, count, true)
  view.setFloat64(8, arity, true)
  writeSemver(view, PRODUCER_VERSION_OFFSET, HEAP_PACKAGE_VERSION)
  return bytes
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary package header length is invalid')
  }
  assertReservedHeaderBytes(bytes)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const kind = KIND_BY_TAG.get(view.getUint8(0))
  if (kind === undefined) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary kind tag is invalid')
  }
  const arity = view.getFloat64(8, true)
  if (HEADER_BY_KIND[kind].arity === 'k') {
    if (!isSafeArity(arity)) {
      throw new HeapParseError('INVALID_ARITY', 'Heap binary k-ary arity must be a safe integer of at least 2')
    }
  } else if (arity !== 2) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary arity must be 2 for a binary kind')
  }
  return { kind, count: view.getUint32(4, true), arity }
}

// The header reserves the bytes after the kind tag and after the producer
// version, so both ranges must decode as zero.
function assertReservedHeaderBytes(bytes: Uint8Array): void {
  for (let index = 1; index < 4; index += 1) {
    if (bytes[index] !== 0) {
      throw reservedHeaderByteError()
    }
  }
  for (let index = PRODUCER_VERSION_OFFSET + SEMVER_BYTES; index < HEADER_BYTES; index += 1) {
    if (bytes[index] !== 0) {
      throw reservedHeaderByteError()
    }
  }
}

function reservedHeaderByteError(): HeapParseError {
  return new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary reserved header bytes must be zero')
}

/**
 * Supplying the codec is a caller contract on both directions of the wire, so
 * an absent one is invalid input rather than a malformed artifact.
 */
function requireElementCodec<A>(codec: ElementCodec<A> | undefined, values: string): ElementCodec<A> {
  if (!isElementCodec(codec)) {
    throw new HeapInvalidInputError('MISSING_ELEMENT_CODEC', `Binary ${values} require the matching element codec`)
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

function encodeRun<A>(
  values: readonly A[],
  codec: ElementCodec<A>,
  description: string,
  options?: InjectiveElementOptions<A>,
): Uint8Array {
  return mapSerializationError(description, () => encodeInjectiveElements(values, codec, options))
}

/**
 * Wire rejects a caller contract for four reasons, and each one has a home in
 * this package's closed invalid-input list. Declaring the translation as a
 * record rather than a switch is what makes it exhaustive under the type
 * checker: removing a code from `HEAP_INVALID_INPUT_ERROR_CODES` fails here.
 */
const serializationCodes: WireSerializationCodeMap<HeapInvalidInputErrorCode> = {
  INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_STRING: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_CODEC_RESULT: 'INVALID_CODEC_RESULT',
  NON_INJECTIVE_CODEC: 'NON_INJECTIVE_CODEC',
}

function mapSerializationError<T>(description: string, write: () => T): T {
  return mapWireSerializationError(
    serializationCodes,
    (code, detail) => new HeapInvalidInputError(code, detail),
    description,
    write,
  )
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

function isJsonProjection(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'schemaVersion' in value
}
