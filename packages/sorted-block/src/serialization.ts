import {
  KNOTKIT_PACKAGE_VERSION,
  type WireSerializationCodeMap,
  artifactFormat,
  requireSection,
  writeSemver,
} from 'knotkit/wire'

import { type SortedBlockInvalidInputErrorCode, SortedBlockInvalidInputError, SortedBlockParseError } from './errors'
import { parseBlock } from './internal/block'
import { constructSortedBlock } from './internal/construct'
import { sortedBlockState } from './internal/state'
import type { SortedBlock, SortedBlockKind } from './sorted-block'

/** Envelope magic: `K K S B`. */
const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x53, 0x42)

/** Version of the package payload this release writes and reads. */
const PAYLOAD_VERSION = 1

/** Bytes of the package header: kind tag, one reserved byte, then the producer version. */
const HEADER_BYTES = 8

/** The one section: the block payload, byte for byte as the block holds it. */
const BLOCK_SECTION = 1

const serializationCodes: WireSerializationCodeMap<SortedBlockInvalidInputErrorCode> = {
  // A block has no element codec, so the codec codes cannot arise; the framing's only failure is an artifact past
  // what the runtime can allocate. They are mapped so the translation stays exhaustive over wire's list.
  INVALID_ARGUMENT: 'MAX_CAPACITY_EXCEEDED',
  INVALID_STRING: 'MAX_CAPACITY_EXCEEDED',
  INVALID_CODEC_RESULT: 'MAX_CAPACITY_EXCEEDED',
  NON_INJECTIVE_CODEC: 'MAX_CAPACITY_EXCEEDED',
}

const KIND_TAGS: Readonly<Record<SortedBlockKind, number>> = Object.freeze({ 'restart-point': 1 })

const FORMAT = artifactFormat({
  name: 'sorted-block',
  magic: MAGIC,
  payloadVersion: PAYLOAD_VERSION,
  kindTags: KIND_TAGS,
  sectionTags: [BLOCK_SECTION],
  parseError: (code, detail) => new SortedBlockParseError(code, detail),
  serializationCodes,
  invalidInputError: (code, detail) => new SortedBlockInvalidInputError(code, detail),
})

/** Optional behavior for binary block serialization. */
export interface SerializeSortedBlockOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

/**
 * Serialize a block into binary bytes that restore the same entries and layout.
 *
 * The block payload is written unchanged — prefix-compressed entries, the restart table, and the trailer — inside a
 * `knotkit/wire` envelope with a producer version. Runs in O(byteLength).
 *
 * @throws {SortedBlockInvalidInputError} With `FOREIGN_SORTED_BLOCK` when `block` was not produced by this package, or
 * `MAX_CAPACITY_EXCEEDED` when the runtime cannot allocate the artifact.
 */
export function serializeSortedBlock(block: SortedBlock, options?: SerializeSortedBlockOptions): Uint8Array {
  const state = sortedBlockState.stateOf(block)
  if (state === undefined) {
    throw new SortedBlockInvalidInputError(
      'FOREIGN_SORTED_BLOCK',
      'serializeSortedBlock accepts a block built by restartPointSortedBlock or deserializeSortedBlock',
    )
  }

  return FORMAT.serialize(() => {
    const header = new Uint8Array(HEADER_BYTES)
    header[0] = FORMAT.kindTag(block.kind)
    writeSemver(new DataView(header.buffer), 2, KNOTKIT_PACKAGE_VERSION)
    return { packageHeader: header, sections: [{ tag: BLOCK_SECTION, bytes: state.layout.payload }] }
  }, options)
}

/**
 * Decode bytes written by {@link serializeSortedBlock}.
 *
 * The payload is validated in full before a block is returned, in O(byte length): the trailer and restart-table
 * geometry, restart offsets that start at 0, strictly ascend, and land on entry boundaries, canonical uint32 varints,
 * entries inside the entries section, a zero shared prefix at every restart point and none longer than the previous
 * key, strictly ascending rebuilt keys, and an entry count equal to the trailer's. The block owns a copy of the bytes.
 *
 * @throws {SortedBlockParseError} With `CORRUPT_BLOCK_PAYLOAD` when the payload breaks one of those rules,
 * `INVALID_PACKAGE_HEADER` for a malformed header, `UNKNOWN_KIND` for a kind tag this release does not read, or a
 * shared wire code from `SORTED_BLOCK_PARSE_ERROR_CODES` for a malformed envelope.
 */
export function deserializeSortedBlock(bytes: Uint8Array): SortedBlock {
  const { packageHeader, sections } = FORMAT.deserialize(bytes)
  if (packageHeader.byteLength !== HEADER_BYTES || packageHeader[1] !== 0) {
    throw new SortedBlockParseError(
      'INVALID_PACKAGE_HEADER',
      'Sorted-block artifact header is not eight bytes with zero reserved',
    )
  }
  const kind = FORMAT.kindOf(packageHeader[0])
  const section = requireSection(
    sections,
    BLOCK_SECTION,
    FORMAT.failures,
    'Sorted-block artifact needs one block section',
  )

  const layout = parseBlock(new Uint8Array(section), (detail) => {
    throw new SortedBlockParseError('CORRUPT_BLOCK_PAYLOAD', detail)
  })
  return constructSortedBlock(kind, layout)
}
