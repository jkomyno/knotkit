import type { KnotkitError } from 'knotkit/errors'

import { WireInvalidInputError } from './errors'
import { failWire, type WireFailureFactories } from './guards'

const MAX_SAFE_INTEGER = BigInt(Number.MAX_SAFE_INTEGER)
const SEMVER_FIELDS = 3
const SEMVER_FIELD_BYTES = 2
const SEMVER_FIELD = /^\d+$/

/** Fixed little-endian field widths: 1, 2, and 4 are uint8/16/32; 8 is a uint64 holding a safe integer. */
export type IntegerWidth = 1 | 2 | 4 | 8

/**
 * Choose the smallest fixed width that can represent `maximum`.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when `maximum` is not a non-negative safe integer.
 */
export function chooseIntegerWidth(maximum: number): IntegerWidth {
  if (!Number.isSafeInteger(maximum) || maximum < 0) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Integer-run maximum must be a non-negative safe integer')
  }

  return maximum <= 0xff ? 1 : maximum <= 0xffff ? 2 : maximum <= 0xffff_ffff ? 4 : 8
}

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

/** The largest value a field of `width` bytes stores: the unsigned maximum for 1, 2, and 4; the safe-integer maximum for 8. */
export function integerWidthMaximum(width: IntegerWidth): number {
  return width === 1 ? 0xff : width === 2 ? 0xffff : width === 4 ? 0xffff_ffff : Number.MAX_SAFE_INTEGER
}

/**
 * Write one unsigned little-endian field of `width` bytes at `offset`.
 *
 * The caller has already bounded `value` to {@link integerWidthMaximum}; this primitive does not re-check it.
 */
export function writeUnsigned(view: DataView, offset: number, width: IntegerWidth, value: number): void {
  if (width === 1) {
    view.setUint8(offset, value)
  } else if (width === 2) {
    view.setUint16(offset, value, true)
  } else if (width === 4) {
    view.setUint32(offset, value, true)
  } else {
    view.setBigUint64(offset, BigInt(value), true)
  }
}

/**
 * Read one unsigned little-endian field of `width` bytes at `offset`.
 *
 * A width-8 field is returned as a `number` and may exceed the safe-integer range; callers that need the safe
 * bound use {@link readIntegerRun}, which rejects it with the package's geometry failure.
 */
export function readUnsigned(view: DataView, offset: number, width: IntegerWidth): number {
  if (width === 1) {
    return view.getUint8(offset)
  }

  if (width === 2) {
    return view.getUint16(offset, true)
  }

  if (width === 4) {
    return view.getUint32(offset, true)
  }

  return Number(view.getBigUint64(offset, true))
}

/**
 * Encode unsigned integers at one declared little-endian width.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when a value does not fit `width`.
 */
export function writeIntegerRun(values: readonly number[], width: IntegerWidth): Uint8Array {
  const maximum = integerWidthMaximum(width)

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]

    if (!Number.isInteger(value) || value < 0 || value > maximum) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', `Integer at index ${index} does not fit width ${width}`)
    }
  }

  const bytes = new Uint8Array(values.length * width)

  if (width === 1) {
    bytes.set(values)
  } else if (width !== 8 && LITTLE_ENDIAN) {
    ;(width === 2 ? new Uint16Array(bytes.buffer) : new Uint32Array(bytes.buffer)).set(values)
  } else {
    const view = new DataView(bytes.buffer)

    for (let index = 0; index < values.length; index += 1) {
      writeUnsigned(view, index * width, width, values[index])
    }
  }

  return bytes
}

/**
 * Validate a declared count against section length, then decode its run.
 *
 * @throws {KnotkitError} The package-owned geometry error selected by `factories`.
 */
export function readIntegerRun<E extends KnotkitError>(
  bytes: Uint8Array,
  width: IntegerWidth,
  count: number,
  factories: WireFailureFactories<E>,
): number[] {
  if (!Number.isSafeInteger(count) || count < 0 || count * width !== bytes.byteLength) {
    failWire(factories, 'invalid-section-geometry', 'Integer-run count does not match its section length')
  }

  const values = Array.from<number>({ length: count }).fill(0)

  if (width === 8) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

    for (let index = 0; index < count; index += 1) {
      values[index] = readSafeUint64(view, index * 8, index, factories)
    }
  } else if (width === 1 || (LITTLE_ENDIAN && bytes.byteOffset % width === 0)) {
    const source =
      width === 1
        ? bytes
        : width === 2
          ? new Uint16Array(bytes.buffer, bytes.byteOffset, count)
          : new Uint32Array(bytes.buffer, bytes.byteOffset, count)

    for (let index = 0; index < count; index += 1) {
      values[index] = source[index]
    }
  } else {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

    for (let index = 0; index < count; index += 1) {
      values[index] = readUnsigned(view, index * width, width)
    }
  }

  return values
}

function readSafeUint64<E extends KnotkitError>(
  view: DataView,
  byteOffset: number,
  index: number,
  factories: WireFailureFactories<E>,
): number {
  const value = view.getBigUint64(byteOffset, true)

  if (value > MAX_SAFE_INTEGER) {
    failWire(factories, 'invalid-section-geometry', `Integer at index ${index} exceeds the safe-integer range`)
  }

  return Number(value)
}

/**
 * Convert an ascending run to first-value-plus-deltas form.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when input is not ascending non-negative safe integers.
 */
export function encodeDeltas(values: readonly number[]): number[] {
  const deltas = Array.from<number>({ length: values.length }).fill(0)

  let previous = 0

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]

    if (!Number.isSafeInteger(value) || value < previous) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'Delta input must be ascending non-negative safe integers')
    }

    deltas[index] = value - previous
    previous = value
  }

  return deltas
}

/**
 * Reconstruct prefix sums from all or one bounded range of a non-negative delta run.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when the range or a delta is invalid.
 */
export function decodeDeltas(
  deltas: readonly number[],
  offset: number = 0,
  count: number = deltas.length - offset,
): number[] {
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(count) ||
    offset < 0 ||
    count < 0 ||
    count > deltas.length - offset
  ) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Delta range exceeds its input')
  }

  const values = Array.from<number>({ length: count }).fill(0)

  let value = 0

  for (let index = 0; index < count; index += 1) {
    const delta = deltas[offset + index]

    if (!Number.isSafeInteger(delta) || delta < 0 || value > Number.MAX_SAFE_INTEGER - delta) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'Delta run contains an invalid value')
    }

    value += delta
    values[index] = value
  }

  return values
}

/**
 * Read a native little-endian uint32 view when compatible, or an equal copied run otherwise.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when the requested run exceeds `bytes`.
 */
export function readUint32ViewOrCopy(bytes: Uint8Array, offset: number, count: number): Uint32Array {
  const byteLength = count * Uint32Array.BYTES_PER_ELEMENT

  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(count) ||
    offset < 0 ||
    count < 0 ||
    byteLength > bytes.byteLength - offset
  ) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Uint32 run exceeds its input')
  }

  const absoluteOffset = bytes.byteOffset + offset

  if (absoluteOffset % Uint32Array.BYTES_PER_ELEMENT === 0 && LITTLE_ENDIAN) {
    return new Uint32Array(bytes.buffer, absoluteOffset, count)
  }

  const values = new Uint32Array(count)
  const view = new DataView(bytes.buffer, absoluteOffset, byteLength)

  for (let index = 0; index < count; index += 1) {
    values[index] = view.getUint32(index * 4, true)
  }

  return values
}

/**
 * Write a producer version as three little-endian unsigned 16-bit fields.
 *
 * Occupies six bytes from `offset`.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` unless `version` is three non-negative integers,
 * each at most 65,535, separated by dots.
 */
export function writeSemver(view: DataView, offset: number, version: string): void {
  const fields = version.split('.')

  if (fields.length !== SEMVER_FIELDS) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', `Version ${version} must be three dot-separated integers`)
  }

  for (let index = 0; index < SEMVER_FIELDS; index += 1) {
    const field = fields[index]
    const value = Number(field)

    if (!SEMVER_FIELD.test(field) || !Number.isInteger(value) || value > 0xffff) {
      throw new WireInvalidInputError(
        'INVALID_ARGUMENT',
        `Version ${version} must be three non-negative integers of at most 65535`,
      )
    }

    view.setUint16(offset + index * SEMVER_FIELD_BYTES, value, true)
  }
}

/** Read the three little-endian unsigned 16-bit fields written by {@link writeSemver}. */
export function readSemver(view: DataView, offset: number): string {
  const major = view.getUint16(offset, true)
  const minor = view.getUint16(offset + SEMVER_FIELD_BYTES, true)
  const patch = view.getUint16(offset + 2 * SEMVER_FIELD_BYTES, true)

  return `${major}.${minor}.${patch}`
}
