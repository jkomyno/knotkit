import { KeyEncodingInvalidInputError, KeyEncodingParseError } from './errors'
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
import { assertBytes } from './internal/validation'

/**
 * Every value domain a tuple part can hold, in tag order. The position of a kind is its wire tag minus one, so the
 * order is part of the format: append new kinds, never reorder.
 */
export const KEY_TUPLE_PART_KINDS: readonly ['bytes', 'string', 'uint32', 'int32', 'uint64', 'int64', 'float64'] =
  Object.freeze(['bytes', 'string', 'uint32', 'int32', 'uint64', 'int64', 'float64'] as const)

/** A value domain a tuple part can hold. */
export type KeyTuplePartKind = (typeof KEY_TUPLE_PART_KINDS)[number]

/** The direction a tuple part sorts in. */
export type KeyDirection = 'ascending' | 'descending'

/** The JavaScript value each tuple part kind holds. */
export interface KeyTuplePartValueByKind {
  readonly bytes: Uint8Array
  readonly string: string
  readonly uint32: number
  readonly int32: number
  readonly uint64: bigint
  readonly int64: bigint
  readonly float64: number
}

/**
 * One element of a composite key: a value, the domain it belongs to, and the direction it sorts in, `'ascending'`
 * when omitted. Narrowing on `kind` narrows `value`.
 */
export type KeyTuplePart = {
  readonly [K in KeyTuplePartKind]: {
    readonly kind: K
    readonly value: KeyTuplePartValueByKind[K]
    readonly direction?: KeyDirection
  }
}[KeyTuplePartKind]

const DESCENDING_TAG_BIT = 0x80

/** Fixed payload width per kind; `undefined` marks a self-delimiting escaped payload. */
const FIXED_WIDTH: Readonly<Record<KeyTuplePartKind, number | undefined>> = Object.freeze({
  bytes: undefined,
  string: undefined,
  uint32: 4,
  int32: 4,
  uint64: 8,
  int64: 8,
  float64: 8,
})

/** A validated part, with string values already converted to their UTF-8 payload. */
interface PreparedPart {
  readonly kind: KeyTuplePartKind
  readonly value: Uint8Array | number | bigint
  readonly mask: number
  readonly tag: number
  readonly length: number
}

function prepare(part: unknown, index: number): PreparedPart {
  if (typeof part !== 'object' || part === null) {
    throw new KeyEncodingInvalidInputError('INVALID_KEY_VALUE', `Tuple part ${index} must be an object`)
  }

  const { kind, value, direction } = part as {
    kind?: unknown
    value?: unknown
    direction?: unknown
  }
  const kindIndex = KEY_TUPLE_PART_KINDS.indexOf(kind as KeyTuplePartKind)

  if (kindIndex === -1) {
    throw new KeyEncodingInvalidInputError(
      'INVALID_KEY_VALUE',
      `Tuple part ${index} has kind ${String(kind)}; expected one of ${KEY_TUPLE_PART_KINDS.join(', ')}`,
    )
  }

  if (direction !== undefined && direction !== 'ascending' && direction !== 'descending') {
    throw new KeyEncodingInvalidInputError(
      'INVALID_KEY_VALUE',
      `Tuple part ${index} has direction ${String(direction)}; expected 'ascending' or 'descending'`,
    )
  }

  const descending = direction === 'descending'
  const mask = descending ? DESCENDING_MASK : ASCENDING_MASK
  const tag = (kindIndex + 1) | (descending ? DESCENDING_TAG_BIT : 0)
  const checkedKind = KEY_TUPLE_PART_KINDS[kindIndex]
  const width = FIXED_WIDTH[checkedKind]

  switch (checkedKind) {
    case 'bytes': {
      assertBytes(value, `Tuple part ${index} value`)
      return {
        kind: checkedKind,
        value,
        mask,
        tag,
        length: 1 + escapedLength(value),
      }
    }
    case 'string': {
      const payload = encodeUtf8Strict(value)

      return {
        kind: checkedKind,
        value: payload,
        mask,
        tag,
        length: 1 + escapedLength(payload),
      }
    }
    case 'uint32': {
      assertUint32(value)
      break
    }
    case 'int32': {
      assertInt32(value)
      break
    }
    case 'uint64': {
      assertUint64(value)
      break
    }
    case 'int64': {
      assertInt64(value)
      break
    }
    case 'float64': {
      assertFloat64(value)
      break
    }
  }

  return {
    kind: checkedKind,
    value: value as number | bigint,
    mask,
    tag,
    length: 1 + (width ?? 0),
  }
}

function write(target: Uint8Array, offset: number, part: PreparedPart): number {
  target[offset] = part.tag
  const start = offset + 1

  switch (part.kind) {
    case 'bytes':
    case 'string': {
      return writeEscaped(target, start, part.value as Uint8Array, part.mask)
    }
    case 'uint32': {
      writeUint32(target, start, part.value as number, part.mask)
      break
    }
    case 'int32': {
      writeInt32(target, start, part.value as number, part.mask)
      break
    }
    case 'uint64': {
      writeUint64(target, start, part.value as bigint, part.mask)
      break
    }
    case 'int64': {
      writeInt64(target, start, part.value as bigint, part.mask)
      break
    }
    case 'float64': {
      writeFloat64(target, start, part.value as number, part.mask)
      break
    }
  }

  return offset + part.length
}

/**
 * Encode a composite key so that `compareBytes` orders encoded tuples lexicographically by part, each part in its own
 * direction: the first part decides, the second breaks ties, and a tuple sorts before every longer tuple it is a
 * prefix of.
 *
 * Each part is a one-byte tag naming its kind and direction, then its payload: the fixed-width scalar encoding, or the
 * escaped encoding for `bytes` and `string`. A descending part writes the bitwise complement of its ascending payload;
 * because every payload is self-delimiting, that reverses its order exactly, including between byte strings of
 * different lengths. Two tuples compare meaningfully only part by part over the same kinds, as in one index schema.
 *
 * Runs in O(total payload bytes) and allocates the result once.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `parts` is not an array, a part's `kind` or
 *   `direction` is unknown, or its `value` is outside the kind's domain, as the matching `encode*Key` would report.
 */
export function encodeKeyTuple(parts: readonly KeyTuplePart[]): Uint8Array {
  if (!Array.isArray(parts)) {
    throw new KeyEncodingInvalidInputError('INVALID_KEY_VALUE', 'Key tuple must be an array of parts')
  }

  const prepared: PreparedPart[] = []

  let length = 0

  for (const [index, part] of parts.entries()) {
    const next = prepare(part, index)

    prepared.push(next)
    length += next.length
  }

  const bytes = new Uint8Array(length)

  let offset = 0

  for (const part of prepared) {
    offset = write(bytes, offset, part)
  }

  return bytes
}

function readPart(bytes: Uint8Array, offset: number): readonly [part: KeyTuplePart, next: number] {
  const tag = bytes[offset]
  const kind = KEY_TUPLE_PART_KINDS[(tag & ~DESCENDING_TAG_BIT) - 1]

  if (kind === undefined) {
    throw new KeyEncodingParseError(
      'UNKNOWN_PART_TAG',
      `Key tuple has tag 0x${tag.toString(16).padStart(2, '0')} at offset ${offset}, which names no part kind`,
    )
  }

  const descending = (tag & DESCENDING_TAG_BIT) !== 0
  const direction: KeyDirection = descending ? 'descending' : 'ascending'
  const mask = descending ? DESCENDING_MASK : ASCENDING_MASK
  const start = offset + 1

  switch (kind) {
    case 'bytes': {
      const [value, next] = readEscaped(bytes, start, mask)

      return [{ kind, value, direction }, next]
    }
    case 'string': {
      const [payload, next] = readEscaped(bytes, start, mask)

      return [{ kind, value: decodeUtf8Strict(payload), direction }, next]
    }
    case 'uint32': {
      return [{ kind, value: readUint32(bytes, start, mask), direction }, start + 4]
    }
    case 'int32': {
      return [{ kind, value: readInt32(bytes, start, mask), direction }, start + 4]
    }
    case 'uint64': {
      return [{ kind, value: readUint64(bytes, start, mask), direction }, start + 8]
    }
    case 'int64': {
      return [{ kind, value: readInt64(bytes, start, mask), direction }, start + 8]
    }
    case 'float64': {
      return [{ kind, value: readFloat64(bytes, start, mask), direction }, start + 8]
    }
  }
}

/**
 * Decode an `encodeKeyTuple` key back into its parts. Every decoded part carries an explicit `direction`.
 *
 * Accepts exactly the bytes `encodeKeyTuple` writes: re-encoding the result reproduces the input byte for byte. An empty
 * array decodes to an empty tuple.
 *
 * @throws {KeyEncodingInvalidInputError} `INVALID_KEY_VALUE` when `bytes` is not a `Uint8Array`.
 * @throws {KeyEncodingParseError} `UNKNOWN_PART_TAG` for a tag that names no kind; `TRUNCATED_KEY` when a payload or
 *   terminator is cut off; `INVALID_ESCAPE_SEQUENCE` for a `0x00` not followed by `0xff` or `0x00`; `INVALID_UTF8` for a
 *   string payload that is not well-formed UTF-8; `NON_CANONICAL_FLOAT64` for a `NaN` or `-0` bit pattern.
 */
export function decodeKeyTuple(bytes: Uint8Array): readonly KeyTuplePart[] {
  assertBytes(bytes, 'Encoded key')

  const parts: KeyTuplePart[] = []

  let offset = 0

  while (offset < bytes.byteLength) {
    const [part, next] = readPart(bytes, offset)

    parts.push(part)
    offset = next
  }

  return parts
}
