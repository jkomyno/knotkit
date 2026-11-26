import {
  ASCENDING_MASK,
  DESCENDING_MASK,
  assertFloat64,
  assertInt32,
  assertInt64,
  assertUint32,
  assertUint64,
  escapedLength,
  readEscaped,
  readFloat64,
  readInt32,
  readInt64,
  readUint32,
  readUint64,
  writeEscaped,
  writeFloat64,
  writeInt32,
  writeInt64,
  writeUint32,
  writeUint64,
} from './internal/codec'
import { decodeUtf8Strict, encodeUtf8Strict } from './internal/utf8'
import { assertBytes, assertConsumed, decodeStart } from './internal/validation'

/**
 * Encode an unsigned 32-bit integer as 4 big-endian bytes, so `compareBytes` orders the keys as the integers.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not an integer in `0 .. 2^32 - 1`.
 */
export function encodeUint32Key(value: number): Uint8Array {
  assertUint32(value)
  const bytes = new Uint8Array(4)

  writeUint32(bytes, 0, value, ASCENDING_MASK)
  return bytes
}

/**
 * Decode the 4-byte `encodeUint32Key` encoding.
 *
 * Every `decode*Key` function follows one rule for `offset`. Without it, `bytes` must be exactly one key and anything
 * after the key is `TRAILING_BYTES`. With it, the key is read in place at `offset` and the bytes after it are left to
 * the caller, which is how a hand-built composite key is read one field at a time.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `bytes` is not a `Uint8Array`, or `INVALID_OFFSET`
 *   when `offset` is not an integer in `0 .. bytes.byteLength`.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY` when fewer than 4 bytes follow `offset`, or `TRAILING_BYTES` when
 *   `offset` is omitted and `bytes` is longer than 4 bytes.
 */
export function decodeUint32Key(bytes: Uint8Array, offset?: number): number {
  const start = decodeStart(bytes, offset)
  const value = readUint32(bytes, start, ASCENDING_MASK)

  assertConsumed(bytes, offset, start + 4)
  return value
}

/**
 * Encode a signed 32-bit integer as 4 big-endian bytes with the sign bit flipped, so negative values sort first.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not an integer in `-2^31 .. 2^31 - 1`.
 */
export function encodeInt32Key(value: number): Uint8Array {
  assertInt32(value)
  const bytes = new Uint8Array(4)

  writeInt32(bytes, 0, value, ASCENDING_MASK)
  return bytes
}

/**
 * Decode the 4-byte `encodeInt32Key` encoding at `offset`.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY` when fewer than 4 bytes follow `offset`, or `TRAILING_BYTES` as
 *   {@link decodeUint32Key}.
 */
export function decodeInt32Key(bytes: Uint8Array, offset?: number): number {
  const start = decodeStart(bytes, offset)
  const value = readInt32(bytes, start, ASCENDING_MASK)

  assertConsumed(bytes, offset, start + 4)
  return value
}

/**
 * Encode an unsigned 64-bit `bigint` as 8 big-endian bytes.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not a `bigint` in `0n .. 2n ** 64n - 1n`.
 */
export function encodeUint64Key(value: bigint): Uint8Array {
  assertUint64(value)
  const bytes = new Uint8Array(8)

  writeUint64(bytes, 0, value, ASCENDING_MASK)
  return bytes
}

/**
 * Decode the 8-byte `encodeUint64Key` encoding at `offset`.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY` when fewer than 8 bytes follow `offset`, or `TRAILING_BYTES` as
 *   {@link decodeUint32Key}.
 */
export function decodeUint64Key(bytes: Uint8Array, offset?: number): bigint {
  const start = decodeStart(bytes, offset)
  const value = readUint64(bytes, start, ASCENDING_MASK)

  assertConsumed(bytes, offset, start + 8)
  return value
}

/**
 * Encode a signed 64-bit `bigint` as 8 big-endian bytes with the sign bit flipped.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not a `bigint` in
 *   `-(2n ** 63n) .. 2n ** 63n - 1n`.
 */
export function encodeInt64Key(value: bigint): Uint8Array {
  assertInt64(value)
  const bytes = new Uint8Array(8)

  writeInt64(bytes, 0, value, ASCENDING_MASK)
  return bytes
}

/**
 * Decode the 8-byte `encodeInt64Key` encoding at `offset`.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY` when fewer than 8 bytes follow `offset`, or `TRAILING_BYTES` as
 *   {@link decodeUint32Key}.
 */
export function decodeInt64Key(bytes: Uint8Array, offset?: number): bigint {
  const start = decodeStart(bytes, offset)
  const value = readInt64(bytes, start, ASCENDING_MASK)

  assertConsumed(bytes, offset, start + 8)
  return value
}

/**
 * Encode a double as 8 bytes that sort in numeric order: `-Infinity` first, `Infinity` last.
 *
 * Takes the IEEE-754 big-endian bits, flips the sign bit of a non-negative value and every bit of a negative one.
 * `-0` is written as `+0`, so the two zeros share one key, as they do under `===`.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is `NaN` or not a number, because `NaN` has
 *   no place in a total order.
 */
export function encodeFloat64Key(value: number): Uint8Array {
  assertFloat64(value)
  const bytes = new Uint8Array(8)

  writeFloat64(bytes, 0, value, ASCENDING_MASK)
  return bytes
}

/**
 * Decode the 8-byte `encodeFloat64Key` encoding at `offset`.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY` when fewer than 8 bytes follow `offset`, `TRAILING_BYTES` as
 *   {@link decodeUint32Key}, or `NON_CANONICAL_FLOAT64` when the bytes hold a `NaN` or `-0` pattern, which no encoder
 *   writes.
 */
export function decodeFloat64Key(bytes: Uint8Array, offset?: number): number {
  const start = decodeStart(bytes, offset)
  const value = readFloat64(bytes, start, ASCENDING_MASK)

  assertConsumed(bytes, offset, start + 8)
  return value
}

/**
 * Encode a byte string so that `compareBytes` orders the keys as the byte strings themselves, and so the key is
 * self-delimiting: it can be followed by more key bytes without changing the order.
 *
 * Writes each `0x00` as `0x00 0xff` and ends with `0x00 0x00`. A byte string that is a prefix of another therefore sorts
 * first, exactly as under {@link compareBytes}. Costs `value.byteLength + 2` bytes plus one per `0x00`.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not a `Uint8Array`.
 */
export function encodeBytesKey(value: Uint8Array): Uint8Array {
  assertBytes(value, 'Byte key')
  const bytes = new Uint8Array(escapedLength(value))

  writeEscaped(bytes, 0, value, ASCENDING_MASK)
  return bytes
}

/**
 * Decode one `encodeBytesKey` encoding at `offset`, returning the byte string and the offset after its terminator.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY` when the bytes end before the terminator,
 *   `INVALID_ESCAPE_SEQUENCE` when a `0x00` is followed by a byte other than `0xff` or `0x00`, or `TRAILING_BYTES` as
 *   {@link decodeUint32Key}.
 */
export function decodeBytesKey(bytes: Uint8Array, offset?: number): readonly [value: Uint8Array, nextOffset: number] {
  const decoded = readEscaped(bytes, decodeStart(bytes, offset), ASCENDING_MASK)

  assertConsumed(bytes, offset, decoded[1])
  return decoded
}

/**
 * Encode a string as its UTF-8 bytes under {@link encodeBytesKey}, so keys sort by Unicode code point.
 *
 * Code point order equals JavaScript's `<` on strings except where a supplementary character (U+10000 and above, held
 * as a surrogate pair) meets a character in U+E000 .. U+FFFF: `<` compares UTF-16 code units and puts the
 * supplementary character first, code point order puts it last.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not a string or holds an unpaired UTF-16
 *   surrogate, which UTF-8 cannot represent; refusing it keeps every decoded key equal to the string encoded.
 */
export function encodeStringKey(value: string): Uint8Array {
  return encodeBytesKey(encodeUtf8Strict(value))
}

/**
 * Decode one `encodeStringKey` encoding at `offset`, returning the string and the offset after its terminator.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY`, `INVALID_ESCAPE_SEQUENCE`, or `TRAILING_BYTES`, as
 *   {@link decodeBytesKey}, or `INVALID_UTF8` when the payload is not well-formed UTF-8.
 */
export function decodeStringKey(bytes: Uint8Array, offset?: number): readonly [value: string, nextOffset: number] {
  const [payload, nextOffset] = decodeBytesKey(bytes, offset)

  return [decodeUtf8Strict(payload), nextOffset]
}

/**
 * The bitwise complement of every byte, as a new array. Reverses the order of fixed-width keys: for two keys of the
 * same length, `compareBytes(invertKeyBytes(a), invertKeyBytes(b)) === compareBytes(b, a)`.
 *
 * Inverting does not reverse keys of different lengths where one is a prefix of the other; use
 * {@link encodeDescendingBytesKey} for a variable-length descending key.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `bytes` is not a `Uint8Array`.
 */
export function invertKeyBytes(bytes: Uint8Array): Uint8Array {
  assertBytes(bytes, 'Key bytes')
  const inverted = new Uint8Array(bytes.byteLength)

  for (let index = 0; index < bytes.byteLength; index += 1) {
    inverted[index] = bytes[index] ^ 0xff
  }

  return inverted
}

/**
 * Encode a byte string so that keys sort in reverse byte-string order, longer before shorter on a shared prefix.
 *
 * The bitwise complement of {@link encodeBytesKey}. Because that encoding is self-delimiting, no key is a prefix of
 * another, so complementing it reverses the order exactly.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `value` is not a `Uint8Array`.
 */
export function encodeDescendingBytesKey(value: Uint8Array): Uint8Array {
  assertBytes(value, 'Byte key')
  const bytes = new Uint8Array(escapedLength(value))

  writeEscaped(bytes, 0, value, DESCENDING_MASK)
  return bytes
}

/**
 * Decode one `encodeDescendingBytesKey` encoding at `offset`, returning the byte string and the offset after it.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` or `INVALID_OFFSET`, as {@link decodeUint32Key}.
 * @throws {KeyEncodingParseError} `TRUNCATED_KEY`, `INVALID_ESCAPE_SEQUENCE`, or `TRAILING_BYTES`, as
 *   {@link decodeBytesKey}.
 */
export function decodeDescendingBytesKey(
  bytes: Uint8Array,
  offset?: number,
): readonly [value: Uint8Array, nextOffset: number] {
  const decoded = readEscaped(bytes, decodeStart(bytes, offset), DESCENDING_MASK)

  assertConsumed(bytes, offset, decoded[1])
  return decoded
}
