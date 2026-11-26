import { KeyEncodingInvalidInputError, KeyEncodingParseError } from '../errors'
import { assertAvailable } from './validation'

/**
 * Byte-level writers and readers shared by the scalar codecs and the tuple codec. Every writer takes an XOR `mask`:
 * `0x00` writes the ascending encoding and `0xff` writes its bitwise complement, the descending encoding. Callers
 * validate values first; these functions only move bytes.
 */

export const ASCENDING_MASK = 0x00
export const DESCENDING_MASK = 0xff

const ESCAPE = 0x00
const ESCAPED_ZERO = 0xff
const TERMINATOR = 0x00

const INT32_SIGN = 0x8000_0000
const UINT32_MAX = 0xffff_ffff
const UINT64_MAX = (1n << 64n) - 1n
const INT64_MIN = -(1n << 63n)
const INT64_MAX = (1n << 63n) - 1n
const INT64_SIGN = 1n << 63n

export function assertUint32(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > UINT32_MAX) {
    throw new KeyEncodingInvalidInputError('INVALID_KEY_VALUE', 'uint32 key must be an integer from 0 through 2^32 - 1')
  }
}

export function assertInt32(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -INT32_SIGN || value > INT32_SIGN - 1) {
    throw new KeyEncodingInvalidInputError(
      'INVALID_KEY_VALUE',
      'int32 key must be an integer from -2^31 through 2^31 - 1',
    )
  }
}

export function assertUint64(value: unknown): asserts value is bigint {
  if (typeof value !== 'bigint' || value < 0n || value > UINT64_MAX) {
    throw new KeyEncodingInvalidInputError(
      'INVALID_KEY_VALUE',
      'uint64 key must be a bigint from 0n through 2n ** 64n - 1n',
    )
  }
}

export function assertInt64(value: unknown): asserts value is bigint {
  if (typeof value !== 'bigint' || value < INT64_MIN || value > INT64_MAX) {
    throw new KeyEncodingInvalidInputError(
      'INVALID_KEY_VALUE',
      'int64 key must be a bigint from -(2n ** 63n) through 2n ** 63n - 1n',
    )
  }
}

export function assertFloat64(value: unknown): asserts value is number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new KeyEncodingInvalidInputError('INVALID_KEY_VALUE', 'float64 key must be a number other than NaN')
  }
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function invertRange(bytes: Uint8Array, start: number, end: number, mask: number): void {
  if (mask === ASCENDING_MASK) {
    return
  }

  for (let index = start; index < end; index += 1) {
    bytes[index] ^= mask
  }
}

/** Undo the mask: the ascending bytes at `[offset, offset + width)`, copied out of a descending encoding when needed. */
function plain(bytes: Uint8Array, offset: number, width: number, mask: number): DataView {
  if (mask === ASCENDING_MASK) {
    return new DataView(bytes.buffer, bytes.byteOffset + offset, width)
  }

  const copy = new Uint8Array(bytes.subarray(offset, offset + width))

  invertRange(copy, 0, width, mask)
  return view(copy)
}

export function writeUint32(target: Uint8Array, offset: number, value: number, mask: number): void {
  view(target).setUint32(offset, value)
  invertRange(target, offset, offset + 4, mask)
}

export function writeInt32(target: Uint8Array, offset: number, value: number, mask: number): void {
  writeUint32(target, offset, (value ^ INT32_SIGN) >>> 0, mask)
}

export function writeUint64(target: Uint8Array, offset: number, value: bigint, mask: number): void {
  view(target).setBigUint64(offset, value)
  invertRange(target, offset, offset + 8, mask)
}

export function writeInt64(target: Uint8Array, offset: number, value: bigint, mask: number): void {
  writeUint64(target, offset, BigInt.asUintN(64, value) ^ INT64_SIGN, mask)
}

export function writeFloat64(target: Uint8Array, offset: number, value: number, mask: number): void {
  // `value === 0` is true for -0 too, so both zeros write the +0 bit pattern.
  view(target).setFloat64(offset, value === 0 ? 0 : value)

  if ((target[offset] & 0x80) === 0) {
    target[offset] ^= 0x80
    invertRange(target, offset, offset + 8, mask)
  } else {
    invertRange(target, offset, offset + 8, mask ^ 0xff)
  }
}

export function readUint32(bytes: Uint8Array, offset: number, mask: number): number {
  assertAvailable(bytes, offset, 4)
  return plain(bytes, offset, 4, mask).getUint32(0)
}

export function readInt32(bytes: Uint8Array, offset: number, mask: number): number {
  return (readUint32(bytes, offset, mask) ^ INT32_SIGN) | 0
}

export function readUint64(bytes: Uint8Array, offset: number, mask: number): bigint {
  assertAvailable(bytes, offset, 8)
  return plain(bytes, offset, 8, mask).getBigUint64(0)
}

export function readInt64(bytes: Uint8Array, offset: number, mask: number): bigint {
  return BigInt.asIntN(64, readUint64(bytes, offset, mask) ^ INT64_SIGN)
}

export function readFloat64(bytes: Uint8Array, offset: number, mask: number): number {
  assertAvailable(bytes, offset, 8)
  const copy = new Uint8Array(bytes.subarray(offset, offset + 8))

  // A set top bit, after undoing the direction mask, marks a non-negative value whose sign bit was flipped.
  if (((copy[0] ^ mask) & 0x80) === 0) {
    invertRange(copy, 0, 8, mask ^ 0xff)
  } else {
    invertRange(copy, 0, 8, mask)
    copy[0] ^= 0x80
  }

  const value = view(copy).getFloat64(0)

  if (Number.isNaN(value) || Object.is(value, -0)) {
    throw new KeyEncodingParseError(
      'NON_CANONICAL_FLOAT64',
      `float64 key at offset ${offset} holds a ${Number.isNaN(value) ? 'NaN' : 'negative zero'} bit pattern, which no encoder writes`,
    )
  }

  return value
}

/** Encoded size of `value` under the escape encoding: one extra byte per `0x00`, plus the two-byte terminator. */
export function escapedLength(value: Uint8Array): number {
  let length = value.byteLength + 2

  for (let index = 0; index < value.byteLength; index += 1) {
    if (value[index] === ESCAPE) {
      length += 1
    }
  }

  return length
}

/** Write the escape encoding of `value` at `offset` and return the offset after it. */
export function writeEscaped(target: Uint8Array, offset: number, value: Uint8Array, mask: number): number {
  let cursor = offset

  for (let index = 0; index < value.byteLength; index += 1) {
    const byte = value[index]

    target[cursor] = byte ^ mask
    cursor += 1

    if (byte === ESCAPE) {
      target[cursor] = ESCAPED_ZERO ^ mask
      cursor += 1
    }
  }

  target[cursor] = ESCAPE ^ mask
  target[cursor + 1] = TERMINATOR ^ mask
  return cursor + 2
}

/** Read one escape-encoded byte string starting at `offset`, returning it and the offset after its terminator. */
export function readEscaped(
  bytes: Uint8Array,
  offset: number,
  mask: number,
): readonly [value: Uint8Array, next: number] {
  // First pass: find the terminator and count the decoded length, so the result is allocated once.
  let cursor = offset
  let length = 0

  for (;;) {
    if (cursor >= bytes.byteLength) {
      throw new KeyEncodingParseError('TRUNCATED_KEY', `Byte key starting at offset ${offset} has no terminator`)
    }

    if ((bytes[cursor] ^ mask) !== ESCAPE) {
      cursor += 1
      length += 1
      continue
    }

    if (cursor + 1 >= bytes.byteLength) {
      throw new KeyEncodingParseError('TRUNCATED_KEY', `Byte key starting at offset ${offset} ends inside an escape`)
    }

    const next = bytes[cursor + 1] ^ mask

    if (next === TERMINATOR) {
      break
    }

    if (next !== ESCAPED_ZERO) {
      throw new KeyEncodingParseError(
        'INVALID_ESCAPE_SEQUENCE',
        `Byte key has escape 0x00 followed by 0x${next.toString(16).padStart(2, '0')} at offset ${cursor}; expected 0xff or 0x00`,
      )
    }

    cursor += 2
    length += 1
  }

  const value = new Uint8Array(length)

  let read = offset

  for (let index = 0; index < length; index += 1) {
    const byte = bytes[read] ^ mask

    value[index] = byte
    read += byte === ESCAPE ? 2 : 1
  }

  return [value, cursor + 2]
}
