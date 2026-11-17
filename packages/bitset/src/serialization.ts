import {
  type WireSerializationCodeMap,
  deserializeEnvelope,
  mapWireSerializationError,
  readUnsigned,
  requireSection,
  serializeEnvelope,
  wireFailureFactories,
  writeSemver,
} from '@knotkit/wire'

import type { Bitset, BitsetKind } from './bitset'
import { type BitsetInvalidInputErrorCode, BitsetInvalidInputError, BitsetParseError } from './errors'
import {
  ARRAY_CONTAINER_MAX,
  type ChunkView,
  CHUNK_WORDS,
  canonicalChunk,
  nextChunk,
  popcount32,
} from './internal/chunks'
import { constructBitset } from './internal/construct'
import { createDenseStorage } from './internal/dense-storage'
import { createRoaringStorage } from './internal/roaring-storage'
import { bitsetState } from './internal/state'
import { failForeign } from './internal/validation'
import { BITSET_PACKAGE_VERSION } from './version'

/** Envelope magic: `K K B S`. */
const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x42, 0x53)

/** Version of the package payload this release writes and reads. */
const PAYLOAD_VERSION = 1

/** Bytes of the package header: kind tag, one reserved byte, then the producer version. */
const HEADER_BYTES = 8

/** Section tags, in write order. */
const KEY_SECTION = 1
const CARDINALITY_SECTION = 2
const CONTAINER_SECTION = 3

/** A sorted-array container holds two bytes per id; a bitmap holds a fixed {@link CHUNK_WORDS} words. */
const ARRAY_BYTES_PER_ID = 2
const BITMAP_BYTES = CHUNK_WORDS * 4

/**
 * The largest `dense` bitmap a decoder will build, and the largest a serializer
 * will write.
 *
 * Enforced in both directions on purpose: without it a payload of a few dozen
 * bytes could name a far chunk and make the decoder allocate the whole id
 * domain, and an encoder could write bytes its own decoder refuses.
 */
export const BITSET_MAX_DECODE_DENSE_BYTES: number = 64 * 1024 * 1024

/** Optional behavior for binary bitset serialization. */
export interface SerializeBitsetOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

const wireFailures = wireFailureFactories((code, detail) => new BitsetParseError(code, detail))

const serializationCodes: WireSerializationCodeMap<BitsetInvalidInputErrorCode> = {
  // Bitset serialization has no element codec, so the two codec codes cannot
  // arise; they are mapped so the translation stays exhaustive over wire's list.
  INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_STRING: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_CODEC_RESULT: 'SERIALIZATION_LIMIT_EXCEEDED',
  NON_INJECTIVE_CODEC: 'SERIALIZATION_LIMIT_EXCEEDED',
}

const KIND_TAGS: Readonly<Record<BitsetKind, number>> = Object.freeze({ roaring: 1, dense: 2 })

/**
 * Serialize a bitset into canonical binary bytes that restore the same layout.
 *
 * The payload is the Roaring format's no-run layout — sorted chunk keys, a
 * cardinality per chunk, then each chunk as a sorted 16-bit id run or a bitmap —
 * inside a `@knotkit/wire` envelope. The bytes are Knotkit's own framing and are
 * not RoaringFormatSpec-compatible.
 *
 * @throws {BitsetInvalidInputError} With code `FOREIGN_BITSET` when `set` was not
 * produced by this package, or `SERIALIZATION_LIMIT_EXCEEDED` when a `dense`
 * bitset's bitmap would exceed {@link BITSET_MAX_DECODE_DENSE_BYTES}.
 */
export function serializeBitset(set: Bitset, options?: SerializeBitsetOptions): Uint8Array {
  const state = bitsetState.stateOf(set)
  if (state === undefined) failForeign('serializeBitset')

  const source = state.kernel.source()
  const keys: number[] = []
  const views: ChunkView[] = []
  let highestKey = -1
  let cursor = nextChunk(source, 0)
  while (cursor !== undefined) {
    keys.push(cursor.key)
    views.push(canonicalChunk(cursor.view))
    highestKey = cursor.key
    cursor = nextChunk(source, cursor.index + 1)
  }

  if (state.kernel.kind === 'dense' && (highestKey + 1) * (BITMAP_BYTES + 4) > BITSET_MAX_DECODE_DENSE_BYTES) {
    throw new BitsetInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      `serializeBitset cannot write a dense bitset spanning ${highestKey + 1} chunks; serialize it as roaring instead`,
    )
  }

  const keyBytes = new Uint8Array(keys.length * 2)
  const keyView = new DataView(keyBytes.buffer)
  const cardinalityBytes = new Uint8Array(keys.length * 4)
  const cardinalityView = new DataView(cardinalityBytes.buffer)
  let containerLength = 0
  for (let index = 0; index < views.length; index += 1) {
    keyView.setUint16(index * 2, keys[index], true)
    cardinalityView.setUint32(index * 4, views[index].cardinality, true)
    containerLength += containerBytes(views[index])
  }

  const containers = new Uint8Array(containerLength)
  let offset = 0
  for (const view of views) {
    offset = writeContainer(view, containers, offset)
  }

  return mapSerializationError(() => {
    const header = new Uint8Array(HEADER_BYTES)
    header[0] = KIND_TAGS[state.kernel.kind]
    writeSemver(new DataView(header.buffer), 2, BITSET_PACKAGE_VERSION)
    return serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: header,
      sections: [
        { tag: KEY_SECTION, bytes: keyBytes },
        { tag: CARDINALITY_SECTION, bytes: cardinalityBytes },
        { tag: CONTAINER_SECTION, bytes: containers },
      ],
      integrity: options?.integrity ?? false,
    })
  })
}

/**
 * Decode bytes written by {@link serializeBitset}, restoring the layout the
 * artifact was serialized from.
 *
 * @throws {BitsetParseError} With a code from `BITSET_PARSE_ERROR_CODES` when the
 * payload is malformed, truncated, unsupported, over budget, or internally
 * inconsistent.
 */
export function deserializeBitset(bytes: Uint8Array): Bitset {
  const envelope = deserializeEnvelope(bytes, MAGIC, wireFailures)
  if (envelope.payloadVersion !== PAYLOAD_VERSION) {
    throw new BitsetParseError(
      'UNSUPPORTED_PAYLOAD_VERSION',
      `Unsupported bitset payload version ${envelope.payloadVersion}`,
    )
  }

  const kind = readHeader(envelope.packageHeader)
  const keyBytes = requireSection(
    envelope.sections,
    KEY_SECTION,
    wireFailures,
    'Bitset artifact needs one chunk-key section',
  )
  const cardinalityBytes = requireSection(
    envelope.sections,
    CARDINALITY_SECTION,
    wireFailures,
    'Bitset artifact needs one cardinality section',
  )
  const containers = requireSection(
    envelope.sections,
    CONTAINER_SECTION,
    wireFailures,
    'Bitset artifact needs one container section',
  )

  if (keyBytes.byteLength % 2 !== 0 || cardinalityBytes.byteLength % 4 !== 0) {
    throw new BitsetParseError('INVALID_SECTION_GEOMETRY', 'Bitset chunk tables must be whole 16-bit and 32-bit fields')
  }

  const chunkCount = keyBytes.byteLength / 2
  if (cardinalityBytes.byteLength / 4 !== chunkCount) {
    throw new BitsetParseError('INVALID_SECTION_GEOMETRY', 'Bitset chunk keys and cardinalities disagree on length')
  }

  const keyView = new DataView(keyBytes.buffer, keyBytes.byteOffset, keyBytes.byteLength)
  const cardinalityView = new DataView(
    cardinalityBytes.buffer,
    cardinalityBytes.byteOffset,
    cardinalityBytes.byteLength,
  )
  let expectedContainers = 0
  let previousKey = -1
  for (let index = 0; index < chunkCount; index += 1) {
    const key = keyView.getUint16(index * 2, true)
    const cardinality = cardinalityView.getUint32(index * 4, true)
    if (key <= previousKey) {
      throw new BitsetParseError('INVALID_ID_SEQUENCE', 'Bitset chunk keys must be strictly increasing')
    }

    if (cardinality === 0 || cardinality > 65_536) {
      throw new BitsetParseError('CARDINALITY_MISMATCH', `Bitset chunk ${key} declares cardinality ${cardinality}`)
    }

    previousKey = key
    expectedContainers += cardinality <= ARRAY_CONTAINER_MAX ? cardinality * ARRAY_BYTES_PER_ID : BITMAP_BYTES
  }

  if (expectedContainers !== containers.byteLength) {
    throw new BitsetParseError(
      'INVALID_SECTION_GEOMETRY',
      `Bitset containers hold ${containers.byteLength} bytes but their cardinalities require ${expectedContainers}`,
    )
  }

  if (kind === 'dense' && (previousKey + 1) * (BITMAP_BYTES + 4) > BITSET_MAX_DECODE_DENSE_BYTES) {
    throw new BitsetParseError(
      'DECODE_BUDGET_EXCEEDED',
      `A dense bitset spanning ${previousKey + 1} chunks exceeds the ${BITSET_MAX_DECODE_DENSE_BYTES}-byte decode budget`,
    )
  }

  const views = validateContainers(containers, cardinalityView, chunkCount)
  const kernel = kind === 'dense' ? createDenseStorage() : createRoaringStorage()
  for (let index = 0; index < chunkCount; index += 1) {
    kernel.applyChunkUnion(keyView.getUint16(index * 2, true), views[index])
  }

  return constructBitset(kernel)
}

function mapSerializationError<T>(write: () => T): T {
  return mapWireSerializationError(
    serializationCodes,
    (code, detail) => new BitsetInvalidInputError(code, detail),
    'bitset artifact',
    write,
  )
}

function readHeader(header: Uint8Array): BitsetKind {
  if (header.byteLength !== HEADER_BYTES || header[1] !== 0) {
    throw new BitsetParseError('INVALID_PACKAGE_HEADER', 'Bitset artifact header is not eight bytes with zero reserved')
  }

  const tag = header[0]
  if (tag === KIND_TAGS.roaring) return 'roaring'
  if (tag === KIND_TAGS.dense) return 'dense'

  throw new BitsetParseError('UNKNOWN_KIND', `Bitset artifact declares unknown kind tag ${tag}`)
}

function containerBytes(view: ChunkView): number {
  return view.form === 'array' ? view.cardinality * ARRAY_BYTES_PER_ID : BITMAP_BYTES
}

function writeContainer(view: ChunkView, target: Uint8Array, offset: number): number {
  const view16 = new DataView(target.buffer, target.byteOffset, target.byteLength)
  if (view.form === 'array') {
    for (let index = 0; index < view.cardinality; index += 1) {
      view16.setUint16(offset + index * ARRAY_BYTES_PER_ID, view.lows[index], true)
    }

    return offset + view.cardinality * ARRAY_BYTES_PER_ID
  }

  for (let word = 0; word < CHUNK_WORDS; word += 1) {
    view16.setUint32(offset + word * 4, view.words[word] ?? 0, true)
  }

  return offset + BITMAP_BYTES
}

function validateContainers(containers: Uint8Array, cardinalityView: DataView, chunkCount: number): ChunkView[] {
  const views: ChunkView[] = []
  const view = new DataView(containers.buffer, containers.byteOffset, containers.byteLength)
  let offset = 0

  for (let index = 0; index < chunkCount; index += 1) {
    const cardinality = cardinalityView.getUint32(index * 4, true)
    if (cardinality <= ARRAY_CONTAINER_MAX) {
      const lows = new Uint16Array(cardinality)
      for (let position = 0; position < cardinality; position += 1) {
        const low = view.getUint16(offset + position * ARRAY_BYTES_PER_ID, true)
        if (position > 0 && low <= lows[position - 1]) {
          throw new BitsetParseError('INVALID_ID_SEQUENCE', 'Bitset array container ids must be strictly increasing')
        }

        lows[position] = low
      }

      offset += cardinality * ARRAY_BYTES_PER_ID
      views.push({ form: 'array', lows, cardinality })
      continue
    }

    const words = new Uint32Array(CHUNK_WORDS)
    let counted = 0
    for (let word = 0; word < CHUNK_WORDS; word += 1) {
      words[word] = readUnsigned(view, offset + word * 4, 4)
      counted += popcount32(words[word])
    }

    if (counted !== cardinality) {
      throw new BitsetParseError(
        'CARDINALITY_MISMATCH',
        `Bitset chunk declares ${cardinality} ids but its bitmap holds ${counted}`,
      )
    }

    offset += BITMAP_BYTES
    views.push({ form: 'bitmap', words, cardinality })
  }

  return views
}
