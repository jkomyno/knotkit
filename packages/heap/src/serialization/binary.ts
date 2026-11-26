import {
  KNOTKIT_PACKAGE_VERSION,
  type ElementCodec,
  type InjectiveElementOptions,
  type WireSerializationCodeMap,
  artifactFormat,
  assertDecodeBudget,
  decodeElements,
  encodeInjectiveElements,
  isElementCodec,
  mapWireSerializationError,
  rejectSection,
  requireSection,
  writeSemver,
} from 'knotkit/wire'
import type { DenseIntegerPriorityQueue, DenseIntegerPriorityQueueKind } from '../dense-integer-priority-queue'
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
import { isSafeArity } from '../internal/heap-kernel'
import {
  HEAP_MAX_DECODE_ELEMENTS,
  assertSerializedEntryInvariant,
  assertSerializedHeapInvariant,
} from './families/support'
import { captureDenseQueue, captureHeap, capturePriorityQueue, restoreDenseQueue } from './support'
import { parseDenseCapacity } from './families/payload'

export { HEAP_MAX_DECODE_ELEMENTS } from './families/support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x48, 0x50)
const PAYLOAD_VERSION = 1
const HEADER_BYTES = 32
const NODES_SECTION = 1
const KEYS_SECTION = 2
const VALUES_SECTION = 3
const PRODUCER_VERSION_OFFSET = 16
const DENSE_CAPACITY_OFFSET = 24
const DENSE_CAPACITY_BYTES = 4

const SEMVER_BYTES = 6

type PriorityQueueArtifactKind = BinaryPriorityQueueKind | KPriorityQueueKind | DenseIntegerPriorityQueueKind
type HeapArtifactKind = BinaryHeapKind | KHeapKind | PriorityQueueArtifactKind

const KIND_TAGS: Readonly<Record<HeapArtifactKind, number>> = Object.freeze({
  'binary-min': 1,
  'binary-max': 2,
  'k-min': 3,
  'k-max': 4,
  'binary-priority-queue-min': 5,
  'binary-priority-queue-max': 6,
  'k-priority-queue-min': 7,
  'k-priority-queue-max': 8,
  'dense-integer-priority-queue-min': 9,
})

/** The arity a header may carry for each kind: exactly 2, or any safe arity of a k-ary layout. */
const ARITY_BY_KIND: Readonly<Record<HeapArtifactKind, 2 | 'k'>> = Object.freeze({
  'binary-min': 2,
  'binary-max': 2,
  'k-min': 'k',
  'k-max': 'k',
  'binary-priority-queue-min': 2,
  'binary-priority-queue-max': 2,
  'k-priority-queue-min': 'k',
  'k-priority-queue-max': 'k',
  'dense-integer-priority-queue-min': 2,
})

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

const FORMAT = artifactFormat({
  name: 'heap',
  magic: MAGIC,
  payloadVersion: PAYLOAD_VERSION,
  kindTags: KIND_TAGS,
  sectionTags: [NODES_SECTION, KEYS_SECTION, VALUES_SECTION],
  wrongFormatHint: 'use the Json deserializers for object projections',
  parseError: (code, detail) => new HeapParseError(code, detail),
  serializationCodes,
  invalidInputError: (code, detail) => new HeapInvalidInputError(code, detail),
})

const wireFailures = FORMAT.failures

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

  return FORMAT.serialize(
    () => ({
      packageHeader: encodeHeader(captured.kind, captured.arity, captured.nodes.length),
      sections: [{ tag: NODES_SECTION, bytes: nodes }],
    }),
    options,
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

  if (queue.kind === 'dense-integer-priority-queue-min') {
    const entries = captureDenseQueue(queue)

    // The dense discriminant is only available on PriorityQueue<number, number>.
    // TypeScript cannot narrow the codec parameters through that conditional type.
    return serializeEntryRuns(
      queue.kind,
      2,
      queue.capacity,
      entries.map(([key]) => key),
      entries.map(([, value]) => value),
      checkedKeyCodec as unknown as ElementCodec<number>,
      checkedValueCodec as unknown as ElementCodec<number>,
      options,
    )
  }

  const captured = capturePriorityQueue(queue, 'serializePriorityQueue')

  return serializeEntryRuns(
    captured.kind,
    captured.arity,
    0,
    captured.keys,
    captured.values,
    checkedKeyCodec,
    checkedValueCodec,
    options,
  )
}

function serializeEntryRuns<K, V>(
  kind: PriorityQueueArtifactKind,
  arity: number,
  capacity: number,
  keysInput: readonly K[],
  valuesInput: readonly V[],
  keyCodec: ElementCodec<K>,
  valueCodec: ElementCodec<V>,
  options: SerializeHeapOptions | undefined,
): Uint8Array {
  assertSerializeCount(keysInput.length)

  // Keys may repeat across entries, so equal keys are allowed to share bytes.
  // Values are unique by the priority-queue contract, so every value run must
  // encode to distinct bytes.
  const keys = encodeRun(keysInput, keyCodec, 'priority-queue keys', { equals: sameValueZero })
  const values = encodeRun(valuesInput, valueCodec, 'priority-queue values')

  return FORMAT.serialize(
    () => ({
      packageHeader: encodeHeader(kind, arity, keysInput.length, capacity),
      sections: [
        { tag: KEYS_SECTION, bytes: keys },
        { tag: VALUES_SECTION, bytes: values },
      ],
    }),
    options,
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
): PriorityQueue<K, V> | DenseIntegerPriorityQueue {
  const artifact = decodeArtifact(value)

  if (!isPriorityQueueKind(artifact.header.kind)) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'A heap artifact cannot be decoded as a priority queue')
  }

  const entries = readEntries(artifact, artifact.header.kind, keyOrder, options)

  switch (artifact.header.kind) {
    case 'dense-integer-priority-queue-min':
      // A dense artifact requires matching numeric codecs and order. readEntries
      // checks caller guards before restoreDenseQueue verifies the numeric layout.
      return restoreDenseQueue(artifact.header.capacity, keyOrder as Order<number>, entries)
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
  kind: PriorityQueueArtifactKind,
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

  if (kind !== 'dense-integer-priority-queue-min') {
    assertSerializedEntryInvariant(kind, artifact.header.arity, keyOrder, keys)
  }

  return keys.map((key, index) => ({ key, value: values[index] }))
}

interface DecodedHeader {
  readonly kind: HeapArtifactKind
  readonly count: number
  readonly arity: number
  readonly capacity: number
}

interface DecodedArtifact {
  readonly header: DecodedHeader
  readonly sections: readonly { readonly tag: number; readonly bytes: Uint8Array }[]
}

function decodeArtifact(value: unknown): DecodedArtifact {
  const { packageHeader, sections } = FORMAT.deserialize(value)
  const header = decodeHeader(packageHeader)

  assertDecodeBudget(header.count, HEAP_MAX_DECODE_ELEMENTS, wireFailures)
  return { header, sections }
}

function encodeHeader(kind: HeapArtifactKind, arity: number, count: number, capacity = 0): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES)
  const view = new DataView(bytes.buffer)

  view.setUint8(0, FORMAT.kindTag(kind))
  view.setUint32(4, count, true)
  view.setFloat64(8, arity, true)
  writeSemver(view, PRODUCER_VERSION_OFFSET, KNOTKIT_PACKAGE_VERSION)
  view.setUint32(DENSE_CAPACITY_OFFSET, capacity, true)
  return bytes
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary package header length is invalid')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const kind = FORMAT.kindOf(view.getUint8(0))
  const dense = kind === 'dense-integer-priority-queue-min'

  assertReservedHeaderBytes(bytes, dense)
  const arity = view.getFloat64(8, true)

  if (ARITY_BY_KIND[kind] === 'k') {
    if (!isSafeArity(arity)) {
      throw new HeapParseError('INVALID_ARITY', 'Heap binary k-ary arity must be a safe integer of at least 2')
    }
  } else if (arity !== 2) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Heap binary arity must be 2 for a binary kind')
  }

  const capacity = dense ? parseDenseCapacity(view.getUint32(DENSE_CAPACITY_OFFSET, true)) : 0
  const count = view.getUint32(4, true)

  if (dense && count > capacity) {
    throw new HeapParseError('INVALID_PACKAGE_HEADER', 'Dense queue entry count exceeds its capacity')
  }

  return { kind, count, arity, capacity }
}

// Bytes after the kind tag and producer version are zero except for the dense capacity field.
function assertReservedHeaderBytes(bytes: Uint8Array, dense: boolean): void {
  for (let index = 1; index < 4; index += 1) {
    if (bytes[index] !== 0) {
      throw reservedHeaderByteError()
    }
  }

  for (let index = PRODUCER_VERSION_OFFSET + SEMVER_BYTES; index < HEADER_BYTES; index += 1) {
    if (dense && index >= DENSE_CAPACITY_OFFSET && index < DENSE_CAPACITY_OFFSET + DENSE_CAPACITY_BYTES) {
      continue
    }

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
  return mapWireSerializationError(
    serializationCodes,
    (code, detail) => new HeapInvalidInputError(code, detail),
    description,
    () => encodeInjectiveElements(values, codec, options),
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

function isPriorityQueueKind(kind: HeapArtifactKind): kind is PriorityQueueArtifactKind {
  return (
    kind === 'binary-priority-queue-min' ||
    kind === 'binary-priority-queue-max' ||
    kind === 'k-priority-queue-min' ||
    kind === 'k-priority-queue-max' ||
    kind === 'dense-integer-priority-queue-min'
  )
}
