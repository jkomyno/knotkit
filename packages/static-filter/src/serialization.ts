import {
  KNOTKIT_PACKAGE_VERSION,
  type WireSerializationCodeMap,
  artifactFormat,
  requireSection,
  writeSemver,
} from 'knotkit/wire'

import { type StaticFilterInvalidInputErrorCode, StaticFilterInvalidInputError, StaticFilterParseError } from './errors'
import { FINGERPRINT_BITS, allocateFingerprints, constructStaticFilter } from './internal/construct'
import {
  type Fingerprints,
  type FuseGeometry,
  MAX_ATTEMPTS,
  MAX_KEYS,
  MAX_SEGMENT_LENGTH,
  MIN_SEGMENT_LENGTH,
  attemptSeedOf,
} from './internal/fuse'
import { staticFilterState } from './internal/state'
import type { StaticFilter, StaticFilterKind } from './static-filter'

/** Envelope magic: `K K S F`. */
const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x53, 0x46)

/** Version of the package payload this release writes and reads. */
const PAYLOAD_VERSION = 1

/** Bytes of the package header: kind tag, one reserved byte, then the producer version. */
const HEADER_BYTES = 8

/** Seeds and geometry: uint64 seed, uint64 attemptSeed, uint32 size, uint32 segmentLength, uint32 segmentCountLength. */
const PARAMETERS_SECTION = 1

/** Every fingerprint in slot order, little-endian for 16-bit fingerprints. */
const FINGERPRINTS_SECTION = 2

const PARAMETERS_BYTES = 28

const serializationCodes: WireSerializationCodeMap<StaticFilterInvalidInputErrorCode> = {
  // A filter has no element codec, so the codec codes cannot arise; the framing's only failure is an artifact past
  // what the runtime can allocate. They are mapped so the translation stays exhaustive over wire's list.
  INVALID_ARGUMENT: 'MAX_CAPACITY_EXCEEDED',
  INVALID_STRING: 'MAX_CAPACITY_EXCEEDED',
  INVALID_CODEC_RESULT: 'MAX_CAPACITY_EXCEEDED',
  NON_INJECTIVE_CODEC: 'MAX_CAPACITY_EXCEEDED',
}

const KIND_TAGS: Readonly<Record<StaticFilterKind, number>> = Object.freeze({ 'binary-fuse-8': 1, 'binary-fuse-16': 2 })

const FORMAT = artifactFormat({
  name: 'static-filter',
  magic: MAGIC,
  payloadVersion: PAYLOAD_VERSION,
  kindTags: KIND_TAGS,
  sectionTags: [PARAMETERS_SECTION, FINGERPRINTS_SECTION],
  parseError: (code, detail) => new StaticFilterParseError(code, detail),
  serializationCodes,
  invalidInputError: (code, detail) => new StaticFilterInvalidInputError(code, detail),
})

/** Optional behavior for binary filter serialization. */
export interface SerializeStaticFilterOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

function fingerprintBytes(fingerprints: Fingerprints): Uint8Array {
  if (fingerprints instanceof Uint8Array) {
    return fingerprints
  }

  const bytes = new Uint8Array(fingerprints.byteLength)
  const view = new DataView(bytes.buffer)

  for (let slot = 0; slot < fingerprints.length; slot += 1) {
    view.setUint16(slot * 2, fingerprints[slot], true)
  }

  return bytes
}

/**
 * Serialize a filter into binary bytes that restore the same answers for every key.
 *
 * Writes the XXH64 seed, the attempt seed that peeled, the key count, the segment geometry, and the fingerprint array
 * inside a `knotkit/wire` envelope with a producer version. Runs in O(byteLength). Two filters built from the same key
 * set and seed serialize to identical bytes, whatever order or repetition the keys arrived in.
 *
 * @throws {StaticFilterInvalidInputError} With `FOREIGN_STATIC_FILTER` when `filter` was not produced by this package,
 * or `MAX_CAPACITY_EXCEEDED` when the runtime cannot allocate the artifact.
 */
export function serializeStaticFilter(filter: StaticFilter, options?: SerializeStaticFilterOptions): Uint8Array {
  const state = staticFilterState.stateOf(filter)

  if (state === undefined) {
    throw new StaticFilterInvalidInputError(
      'FOREIGN_STATIC_FILTER',
      'serializeStaticFilter accepts a filter built by binaryFuse8StaticFilter, binaryFuse16StaticFilter, or deserializeStaticFilter',
    )
  }

  return FORMAT.serialize(() => {
    const header = new Uint8Array(HEADER_BYTES)

    header[0] = FORMAT.kindTag(filter.kind)
    writeSemver(new DataView(header.buffer), 2, KNOTKIT_PACKAGE_VERSION)
    const parameters = new Uint8Array(PARAMETERS_BYTES)
    const view = new DataView(parameters.buffer)

    view.setBigUint64(0, state.seed, true)
    view.setBigUint64(8, state.attemptSeed, true)
    view.setUint32(16, filter.size, true)
    view.setUint32(20, state.geometry.segmentLength, true)
    view.setUint32(24, state.geometry.segmentCountLength, true)
    return {
      packageHeader: header,
      sections: [
        { tag: PARAMETERS_SECTION, bytes: parameters },
        { tag: FINGERPRINTS_SECTION, bytes: fingerprintBytes(state.fingerprints) },
      ],
    }
  }, options)
}

function corrupt(detail: string): never {
  throw new StaticFilterParseError('CORRUPT_FILTER_PAYLOAD', detail)
}

/**
 * Check the geometry a payload declares against every invariant a probe relies on.
 *
 * The geometry is checked structurally rather than recomputed from `size`, because the reference sizing uses
 * floating-point logarithms whose last bit a runtime does not guarantee.
 */
function parseGeometry(size: number, segmentLength: number, segmentCountLength: number): FuseGeometry {
  if (size > MAX_KEYS) {
    corrupt(`Static filter declares ${size} keys, past the ${MAX_KEYS} one filter holds`)
  }

  if (size === 0) {
    if (segmentLength !== 0 || segmentCountLength !== 0) {
      corrupt('An empty static filter has segment length 0 and no slots')
    }

    return { segmentLength: 0, segmentCountLength: 0, arrayLength: 0 }
  }

  if (
    segmentLength < MIN_SEGMENT_LENGTH ||
    segmentLength > MAX_SEGMENT_LENGTH ||
    (segmentLength & (segmentLength - 1)) !== 0
  ) {
    corrupt(`Segment length ${segmentLength} is not a power of two in [${MIN_SEGMENT_LENGTH}, ${MAX_SEGMENT_LENGTH}]`)
  }

  if (segmentCountLength === 0 || segmentCountLength % segmentLength !== 0) {
    corrupt(`Segment count length ${segmentCountLength} is not a positive multiple of segment length ${segmentLength}`)
  }

  const arrayLength = segmentCountLength + 2 * segmentLength

  if (arrayLength > 0x7fff_ffff) {
    corrupt(`Static filter declares ${arrayLength} slots, past the 2^31 - 1 a probe addresses`)
  }

  if (size > arrayLength) {
    corrupt(`${size} keys cannot each own a slot of ${arrayLength}`)
  }

  return { segmentLength, segmentCountLength, arrayLength }
}

function parseFingerprints(kind: StaticFilterKind, bytes: Uint8Array, arrayLength: number): Fingerprints {
  const width = FINGERPRINT_BITS[kind] / 8

  if (bytes.byteLength !== arrayLength * width) {
    corrupt(
      `Fingerprint section holds ${bytes.byteLength} bytes, and ${arrayLength} ${kind} slots need ${arrayLength * width}`,
    )
  }

  const fingerprints = allocateFingerprints(kind, arrayLength)

  if (fingerprints instanceof Uint8Array) {
    fingerprints.set(bytes)
  } else {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

    for (let slot = 0; slot < arrayLength; slot += 1) {
      fingerprints[slot] = view.getUint16(slot * 2, true)
    }
  }

  return fingerprints
}

/**
 * Decode bytes written by {@link serializeStaticFilter}.
 *
 * The payload is validated before a filter is returned, in O(byte length): a parameters section of exactly 28 bytes, a
 * key count of at most 2^30, a segment length that is a power of two in `[4, 2^18]`, a segment count length that is a
 * positive multiple of it, at least one slot per key, a fingerprint section of exactly one or two bytes per slot, an
 * attempt seed that one of the first 100 construction attempts under the seed draws, and, for an empty filter, no
 * slots at all. Fingerprint values cannot be checked without the keys; pass `{ integrity: true }` when serializing to
 * catch accidental corruption. The filter owns a copy of the bytes.
 *
 * @throws {StaticFilterParseError} With `CORRUPT_FILTER_PAYLOAD` when the payload breaks one of those rules,
 * `INVALID_PACKAGE_HEADER` for a malformed header, `UNKNOWN_KIND` for a kind tag this release does not read, or a
 * shared wire code from `STATIC_FILTER_PARSE_ERROR_CODES` for a malformed envelope.
 */
export function deserializeStaticFilter(bytes: Uint8Array): StaticFilter {
  const { packageHeader, sections } = FORMAT.deserialize(bytes)

  if (packageHeader.byteLength !== HEADER_BYTES || packageHeader[1] !== 0) {
    throw new StaticFilterParseError(
      'INVALID_PACKAGE_HEADER',
      'Static-filter artifact header is not eight bytes with zero reserved',
    )
  }

  const kind = FORMAT.kindOf(packageHeader[0])
  const parameters = requireSection(
    sections,
    PARAMETERS_SECTION,
    FORMAT.failures,
    'Static-filter artifact needs one parameters section',
  )
  const fingerprintSection = requireSection(
    sections,
    FINGERPRINTS_SECTION,
    FORMAT.failures,
    'Static-filter artifact needs one fingerprints section',
  )

  if (parameters.byteLength !== PARAMETERS_BYTES) {
    corrupt(`Parameters section holds ${parameters.byteLength} bytes, not ${PARAMETERS_BYTES}`)
  }

  const view = new DataView(parameters.buffer, parameters.byteOffset, parameters.byteLength)
  const seed = view.getBigUint64(0, true)
  const attemptSeed = view.getBigUint64(8, true)
  const size = view.getUint32(16, true)
  const geometry = parseGeometry(size, view.getUint32(20, true), view.getUint32(24, true))

  if (!Array.from({ length: MAX_ATTEMPTS }, (_, attempt) => attemptSeedOf(seed, attempt)).includes(attemptSeed)) {
    corrupt(`Attempt seed ${attemptSeed} is not drawn by any of the first ${MAX_ATTEMPTS} attempts under seed ${seed}`)
  }

  const fingerprints = parseFingerprints(kind, fingerprintSection, geometry.arrayLength)

  return constructStaticFilter(kind, size, { seed, attemptSeed, geometry, fingerprints })
}
