import type { KnotkitError } from 'knotkit/errors'

import { WireInvalidInputError } from './errors'
import { failWire, type WireFailureFactories } from './guards'
import { decodeUtf8Strict, encodeUtf8Strict } from './internal/utf8'

const HEADER_BYTES = 8
const OFFSET_BYTES = 4

/**
 * Encode strings as flags, byte offsets, and one contiguous UTF-8 blob.
 *
 * @throws {WireInvalidInputError} With `INVALID_STRING` when a string contains an unpaired surrogate, or
 * `INVALID_ARGUMENT` when the encoded table exceeds a representable limit.
 */
export function encodeStringTable(strings: readonly string[]): Uint8Array {
  const encoded: Uint8Array[] = []

  let blobLength = 0
  let ascii = true

  for (let index = 0; index < strings.length; index += 1) {
    const value = strings[index]

    let bytes: Uint8Array

    try {
      bytes = encodeUtf8Strict(value)
    } catch {
      throw new WireInvalidInputError('INVALID_STRING', `String at index ${index} contains an unpaired surrogate`)
    }

    encoded.push(bytes)
    blobLength += bytes.byteLength

    if (!Number.isSafeInteger(blobLength) || blobLength > 0xffff_ffff) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'String-table UTF-8 data exceeds the unsigned 32-bit limit')
    }

    if (bytes.byteLength !== value.length) {
      ascii = false
    }
  }

  const offsetsLength = (strings.length + 1) * OFFSET_BYTES
  const outputLength = HEADER_BYTES + offsetsLength + blobLength

  if (!Number.isSafeInteger(outputLength) || outputLength > 0xffff_ffff) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'String table exceeds the unsigned 32-bit limit')
  }

  let output: Uint8Array

  try {
    output = new Uint8Array(outputLength)
  } catch {
    throw new WireInvalidInputError('INVALID_ARGUMENT', "String table exceeds this runtime's allocation limit")
  }

  const view = new DataView(output.buffer)

  view.setUint8(0, ascii ? 1 : 0)
  view.setUint32(4, strings.length, true)
  let blobOffset = 0

  for (let index = 0; index < encoded.length; index += 1) {
    view.setUint32(HEADER_BYTES + index * OFFSET_BYTES, blobOffset, true)
    output.set(encoded[index], HEADER_BYTES + offsetsLength + blobOffset)
    blobOffset += encoded[index].byteLength
  }

  view.setUint32(HEADER_BYTES + strings.length * OFFSET_BYTES, blobOffset, true)
  return output
}

/**
 * Validate and decode a UTF-8 string table.
 *
 * @throws {KnotkitError} The package-owned parse error selected by `factories` for invalid input.
 */
export function decodeStringTable<E extends KnotkitError>(
  input: Uint8Array,
  factories: WireFailureFactories<E>,
  expectedCount?: number,
): string[] {
  if (input.byteLength < HEADER_BYTES) {
    failWire(factories, 'truncated-payload', 'String table header is truncated')
  }

  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)
  const ascii = view.getUint8(0)

  if ((ascii !== 0 && ascii !== 1) || view.getUint8(1) !== 0 || view.getUint16(2, true) !== 0) {
    failWire(factories, 'nonzero-padding', 'String table flags or reserved bytes are invalid')
  }

  const count = view.getUint32(4, true)

  if (expectedCount !== undefined && count !== expectedCount) {
    failWire(factories, 'invalid-section-geometry', 'String table count does not match its package header')
  }

  const offsetsLength = (count + 1) * OFFSET_BYTES
  const blobStart = HEADER_BYTES + offsetsLength

  if (blobStart > input.byteLength) {
    failWire(factories, 'truncated-payload', 'String table offsets exceed the section')
  }

  const blob = input.subarray(blobStart)
  const offsets = Array.from<number>({ length: count + 1 }).fill(0)

  for (let index = 0; index <= count; index += 1) {
    offsets[index] = view.getUint32(HEADER_BYTES + index * OFFSET_BYTES, true)

    if (offsets[index] > blob.byteLength || (index > 0 && offsets[index] < offsets[index - 1])) {
      failWire(factories, 'invalid-section-geometry', 'String table offset sequence is invalid')
    }
  }

  if (offsets[0] !== 0 || offsets[count] !== blob.byteLength) {
    failWire(factories, 'invalid-section-geometry', 'String table offsets do not close over the UTF-8 blob')
  }

  if (ascii === 1 && blob.some((byte) => byte > 0x7f)) {
    failWire(factories, 'invalid-codec-result', 'String table ASCII flag covers non-ASCII UTF-8')
  }

  const strings = Array.from<string>({ length: count }).fill('')

  for (let index = 0; index < count; index += 1) {
    try {
      strings[index] = decodeUtf8Strict(blob.subarray(offsets[index], offsets[index + 1]))
    } catch {
      failWire(factories, 'invalid-codec-result', `String table entry ${index} contains malformed UTF-8`)
    }
  }

  return strings
}
