import type { KnotkitError } from '@knotkit/errors'

import { WireInvalidInputError } from './errors'
import type { WireFailureReason } from './failure-reasons'
import { assertStableBuffer, failWire, type WireFailureFactories } from './guards'

const ENVELOPE_VERSION = 1
const PREFIX_BYTES = 16
const DIRECTORY_ENTRY_BYTES = 12
const ALIGNMENT = 8
const INTEGRITY_SECTION_TAG = 0xff
const MAX_PAYLOAD_BYTES = 0xffff_ffff
const CRC32_POLYNOMIAL = 0xedb8_8320
const CRC32_TABLE = createCrc32Table()

/** One named opaque payload section in a binary envelope. */
export interface WireSection {
  readonly tag: number
  readonly bytes: Uint8Array
}

/** Inputs for one canonical binary envelope. */
export interface WireEnvelopeInput {
  readonly magic: Uint8Array
  readonly payloadVersion: number
  readonly packageHeader: Uint8Array
  readonly sections: readonly WireSection[]
  /** Add and populate a CRC-32 integrity section. */
  readonly integrity?: boolean
}

/** A decoded envelope, retaining only byte copies controlled by its caller. */
export interface WireEnvelope {
  readonly payloadVersion: number
  readonly packageHeader: Uint8Array
  readonly sections: readonly WireSection[]
}

/** Controls which validated sections receive an owned byte copy. */
export interface WireEnvelopeDecodeOptions {
  /** Retain a section when its tag is recognized by the package decoder. Defaults to every tag. */
  readonly retainSection?: (tag: number) => boolean
}

/**
 * Serialize package bytes into a little-endian, aligned, sectioned envelope.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when header values, section tags, or artifact size are invalid.
 */
export function serializeEnvelope(input: WireEnvelopeInput): Uint8Array {
  if (input.magic.byteLength !== 4) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Wire envelope magic must be exactly four bytes')
  }
  const sections = input.integrity
    ? [...input.sections, { tag: INTEGRITY_SECTION_TAG, bytes: new Uint8Array(4) }]
    : input.sections
  if (
    !isByte(input.payloadVersion) ||
    input.packageHeader.byteLength > 0xffff ||
    sections.length > 0xffff ||
    input.sections.some((section) => section.tag === INTEGRITY_SECTION_TAG)
  ) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Wire envelope header values are out of range')
  }

  let bodyLength = input.packageHeader.byteLength + sections.length * DIRECTORY_ENTRY_BYTES
  bodyLength = checkedAlignedLength(bodyLength)

  for (const section of sections) {
    if (!isByte(section.tag)) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'Wire envelope section tags must be bytes')
    }
    bodyLength = checkedAlignedLength(bodyLength + section.bytes.byteLength)
  }

  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(PREFIX_BYTES + bodyLength)
  } catch {
    throw new WireInvalidInputError('INVALID_ARGUMENT', "Wire envelope exceeds this runtime's allocation limit")
  }
  const view = new DataView(bytes.buffer)
  bytes.set(input.magic, 0)
  view.setUint8(4, ENVELOPE_VERSION)
  view.setUint8(5, input.payloadVersion)
  view.setUint16(6, sections.length, true)
  view.setUint16(8, input.packageHeader.byteLength, true)
  view.setUint16(10, 0, true)
  view.setUint32(12, bodyLength, true)
  bytes.set(input.packageHeader, PREFIX_BYTES)

  const directoryStart = PREFIX_BYTES + input.packageHeader.byteLength
  let sectionOffset = PREFIX_BYTES + align(input.packageHeader.byteLength + sections.length * DIRECTORY_ENTRY_BYTES)
  let integrityOffset = -1
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index]
    const directoryOffset = directoryStart + index * DIRECTORY_ENTRY_BYTES
    view.setUint8(directoryOffset, section.tag)
    view.setUint32(directoryOffset + 4, sectionOffset, true)
    view.setUint32(directoryOffset + 8, section.bytes.byteLength, true)
    bytes.set(section.bytes, sectionOffset)
    if (section.tag === INTEGRITY_SECTION_TAG) {
      integrityOffset = sectionOffset
    }
    sectionOffset += section.bytes.byteLength
    sectionOffset = align(sectionOffset)
  }

  if (integrityOffset !== -1) {
    view.setUint32(integrityOffset, crc32(bytes), true)
  }

  return bytes
}

/**
 * Validate and decode an envelope before a structure allocates mutable state.
 * Unknown section tags are validated but need not be copied into the result.
 *
 * @throws {KnotkitError} The package-owned parse error selected by `factories` for invalid input.
 */
export function deserializeEnvelope<E extends KnotkitError>(
  bytes: Uint8Array,
  magic: Uint8Array,
  factories: WireFailureFactories<E>,
  options?: WireEnvelopeDecodeOptions,
): WireEnvelope {
  assertStableBuffer(bytes, factories)
  if (magic.byteLength !== 4 || bytes.byteLength < PREFIX_BYTES) {
    return invalid(factories, 'truncated-payload', 'Binary envelope is truncated')
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let index = 0; index < magic.byteLength; index += 1) {
    if (bytes[index] !== magic[index]) {
      return invalid(factories, 'invalid-magic', 'Binary envelope has foreign magic bytes')
    }
  }
  if (view.getUint8(4) !== ENVELOPE_VERSION) {
    return invalid(factories, 'unsupported-envelope-version', 'Binary envelope version is not supported')
  }
  if (view.getUint16(10, true) !== 0) {
    return invalid(factories, 'nonzero-padding', 'Binary envelope reserved bytes must be zero')
  }

  const sectionCount = view.getUint16(6, true)
  const packageHeaderLength = view.getUint16(8, true)
  const payloadLength = view.getUint32(12, true)
  if (payloadLength !== bytes.byteLength - PREFIX_BYTES) {
    return invalid(factories, 'truncated-payload', 'Binary envelope payload length does not match its buffer')
  }

  const directoryLength = sectionCount * DIRECTORY_ENTRY_BYTES
  const directoryEnd = PREFIX_BYTES + packageHeaderLength + directoryLength
  if (directoryEnd > bytes.byteLength) {
    return invalid(factories, 'invalid-section-geometry', 'Binary envelope directory exceeds its payload')
  }
  const firstSectionOffset = PREFIX_BYTES + align(packageHeaderLength + directoryLength)
  if (!zero(bytes, directoryEnd, firstSectionOffset)) {
    return invalid(factories, 'nonzero-padding', 'Binary envelope directory padding must be zero')
  }

  const sections: WireSection[] = []
  let integrityOffset = -1
  let integrityValue = -1
  let expectedOffset = firstSectionOffset
  for (let index = 0; index < sectionCount; index += 1) {
    const directoryOffset = PREFIX_BYTES + packageHeaderLength + index * DIRECTORY_ENTRY_BYTES
    if (bytes[directoryOffset + 1] !== 0 || bytes[directoryOffset + 2] !== 0 || bytes[directoryOffset + 3] !== 0) {
      return invalid(factories, 'nonzero-padding', 'Binary envelope directory reserved bytes must be zero')
    }
    const offset = view.getUint32(directoryOffset + 4, true)
    const length = view.getUint32(directoryOffset + 8, true)
    if (offset % ALIGNMENT !== 0) {
      return invalid(factories, 'misaligned-section', 'Binary envelope section offset is not eight-byte aligned')
    }
    if (offset !== expectedOffset || length > bytes.byteLength - offset) {
      return invalid(factories, 'invalid-section-geometry', 'Binary envelope sections must partition the payload')
    }
    const end = offset + length
    const alignedEnd = align(end)
    if (alignedEnd > bytes.byteLength || !zero(bytes, end, alignedEnd)) {
      return invalid(factories, 'nonzero-padding', 'Binary envelope section padding must be zero')
    }
    const tag = bytes[directoryOffset]
    if (tag === INTEGRITY_SECTION_TAG) {
      if (length !== 4 || integrityOffset !== -1) {
        return invalid(factories, 'invalid-section-geometry', 'Binary envelope integrity section is invalid')
      }
      integrityOffset = offset
      integrityValue = view.getUint32(offset, true)
    } else if (options?.retainSection?.(tag) ?? true) {
      sections.push({ tag, bytes: bytes.slice(offset, end) })
    }
    expectedOffset = alignedEnd
  }
  if (expectedOffset !== bytes.byteLength) {
    return invalid(factories, 'invalid-section-geometry', 'Binary envelope has an unaccounted payload gap')
  }
  if (integrityOffset !== -1) {
    if (crc32WithZeroedRange(bytes, integrityOffset, 4) !== integrityValue) {
      return invalid(factories, 'integrity-mismatch', 'Binary envelope integrity checksum does not match')
    }
  }

  return {
    payloadVersion: view.getUint8(5),
    packageHeader: bytes.slice(PREFIX_BYTES, PREFIX_BYTES + packageHeaderLength),
    sections,
  }
}

/** Compute the standard reflected CRC-32 used by integrity sections. */
export function crc32(bytes: Uint8Array): number {
  return crc32WithZeroedRange(bytes, -1, 0)
}

function crc32WithZeroedRange(bytes: Uint8Array, zeroOffset: number, zeroLength: number): number {
  let crc = 0xffff_ffff
  const zeroEnd = zeroOffset + zeroLength
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = index >= zeroOffset && index < zeroEnd ? 0 : bytes[index]
    crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ byte) & 0xff]
  }
  return (crc ^ 0xffff_ffff) >>> 0
}

function createCrc32Table(): Uint32Array {
  const table = new Uint32Array(256)
  for (let byte = 0; byte < table.length; byte += 1) {
    let crc = byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (CRC32_POLYNOMIAL & -(crc & 1))
    }
    table[byte] = crc >>> 0
  }
  return table
}

function invalid<E extends KnotkitError>(
  factories: WireFailureFactories<E>,
  reason: WireFailureReason,
  detail: string,
): never {
  return failWire(factories, reason, detail)
}

function align(value: number): number {
  return Math.ceil(value / ALIGNMENT) * ALIGNMENT
}

function checkedAlignedLength(value: number): number {
  const aligned = align(value)
  if (!Number.isSafeInteger(aligned) || aligned > MAX_PAYLOAD_BYTES) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Wire envelope exceeds its unsigned 32-bit payload limit')
  }
  return aligned
}

function isByte(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 0xff
}

function zero(bytes: Uint8Array, start: number, end: number): boolean {
  for (let index = start; index < end; index += 1) {
    if (bytes[index] !== 0) {
      return false
    }
  }
  return true
}
