import { KnotkitError, safeString } from '@knotkit/errors'

import { WireInvalidInputError, type WireInvalidInputErrorCode } from './errors'
import { failWire, type WireFailureFactories } from './guards'
import { byteKey } from './internal/byte-key'
import { decodeUtf8Strict, encodeUtf8Strict } from './internal/utf8'

/** An injective, pure byte codec supplied when a structure stores generic values. */
export interface ElementCodec<Value> {
  /** @throws {Error} A codec-defined error when `value` is outside its exact domain. */
  readonly encode: (value: Value) => Uint8Array
  /** @throws {Error} A codec-defined error when `bytes` do not begin with one encoded value. */
  readonly decode: (bytes: Uint8Array) => { readonly value: Value; readonly bytesRead: number }
}

/** Whether a runtime value has the callable shape of an element codec. */
export function isElementCodec<Value>(value: unknown): value is ElementCodec<Value> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Partial<ElementCodec<Value>>).encode === 'function' &&
    typeof (value as Partial<ElementCodec<Value>>).decode === 'function'
  )
}

/**
 * Encode values as one contiguous codec run.
 *
 * @throws {WireInvalidInputError} With `INVALID_ARGUMENT` when a codec throws or returns invalid bytes.
 * @throws {KnotkitError} A package error thrown directly by a caller-supplied codec.
 */
export function encodeElements<Value>(values: readonly Value[], codec: ElementCodec<Value>): Uint8Array {
  const encoded = values.map((value, index) => encodeOne(value, index, codec, 'INVALID_ARGUMENT', 'INVALID_ARGUMENT'))
  return concatenate(encoded)
}

/** Controls which repeated values an injective element run accepts. */
export interface InjectiveElementOptions<Value> {
  /**
   * Decide whether two values that encoded to identical bytes are one value.
   * When absent, every position must encode to distinct bytes.
   */
  readonly equals?: (left: Value, right: Value) => boolean
}

/**
 * Encode values as one contiguous codec run, proving the codec injective over them.
 *
 * Two positions may share an encoding only when `equals` reports them equal, so
 * a structure whose round trip depends on distinct bytes per stored value fails
 * before an artifact is emitted rather than after it is restored.
 *
 * @throws {WireInvalidInputError} With `INVALID_CODEC_RESULT` when a codec throws or returns a non-`Uint8Array`,
 * `NON_INJECTIVE_CODEC` when it emits no bytes or repeats bytes across distinct values, and `INVALID_ARGUMENT`
 * when the run exceeds a representable length.
 * @throws {KnotkitError} A package error thrown directly by a caller-supplied codec.
 */
export function encodeInjectiveElements<Value>(
  values: readonly Value[],
  codec: ElementCodec<Value>,
  options?: InjectiveElementOptions<Value>,
): Uint8Array {
  const equals = options?.equals
  const valueByEncoding = new Map<string, Value>()
  const encoded = values.map((value, index) => {
    const bytes = encodeOne(value, index, codec, 'INVALID_CODEC_RESULT', 'NON_INJECTIVE_CODEC')
    const key = byteKey(bytes)
    if (valueByEncoding.has(key)) {
      if (equals === undefined || !equals(valueByEncoding.get(key) as Value, value)) {
        throw new WireInvalidInputError(
          'NON_INJECTIVE_CODEC',
          `Element codec emitted identical bytes for distinct values at index ${index}`,
        )
      }
    } else {
      valueByEncoding.set(key, value)
    }
    return bytes
  })
  return concatenate(encoded)
}

function encodeOne<Value>(
  value: Value,
  index: number,
  codec: ElementCodec<Value>,
  invalidResult: WireInvalidInputErrorCode,
  missingBytes: WireInvalidInputErrorCode,
): Uint8Array {
  let bytes: unknown
  try {
    bytes = codec.encode(value)
  } catch (error) {
    if (error instanceof KnotkitError) throw error
    throw new WireInvalidInputError(invalidResult, `Element codec failed at index ${index}: ${safeString(error)}`)
  }
  if (!(bytes instanceof Uint8Array)) {
    throw new WireInvalidInputError(invalidResult, `Element codec must return Uint8Array bytes for value ${index}`)
  }
  if (bytes.byteLength === 0) {
    throw new WireInvalidInputError(missingBytes, `Element codec must emit at least one byte for value ${index}`)
  }
  return bytes
}

function concatenate(encoded: readonly Uint8Array[]): Uint8Array {
  let byteLength = 0
  for (const value of encoded) {
    byteLength += value.byteLength
    if (!Number.isSafeInteger(byteLength) || byteLength > 0xffff_ffff) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'Encoded element run exceeds the unsigned 32-bit limit')
    }
  }
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(byteLength)
  } catch {
    throw new WireInvalidInputError('INVALID_ARGUMENT', "Encoded element run exceeds this runtime's allocation limit")
  }
  let offset = 0
  for (const value of encoded) {
    bytes.set(value, offset)
    offset += value.byteLength
  }
  return bytes
}

/**
 * Decode a bounded run into staging values before a structure is materialized.
 *
 * @throws {KnotkitError} The package-owned parse error selected by `factories` when the codec result is invalid.
 */
export function decodeElements<Value, E extends KnotkitError>(
  bytes: Uint8Array,
  count: number,
  codec: ElementCodec<Value>,
  factories: WireFailureFactories<E>,
  isValue?: (value: unknown) => value is Value,
): Value[] {
  const values: Value[] = []
  let offset = 0
  for (let index = 0; index < count; index += 1) {
    let decoded: unknown
    try {
      decoded = codec.decode(bytes.subarray(offset))
    } catch (error) {
      failWire(factories, 'invalid-codec-result', `Element codec failed at index ${index}: ${safeString(error)}`)
    }
    if (typeof decoded !== 'object' || decoded === null) {
      failWire(factories, 'invalid-codec-result', `Element codec result at index ${index} is invalid`)
    }
    let value: unknown
    let bytesRead: unknown
    try {
      value = (decoded as { readonly value?: unknown }).value
      bytesRead = (decoded as { readonly bytesRead?: unknown }).bytesRead
    } catch (error) {
      failWire(factories, 'invalid-codec-result', `Element codec result at index ${index} failed: ${safeString(error)}`)
    }
    if (
      !Number.isSafeInteger(bytesRead) ||
      (bytesRead as number) <= 0 ||
      (bytesRead as number) > bytes.byteLength - offset ||
      (isValue !== undefined && !isValue(value))
    ) {
      failWire(factories, 'invalid-codec-result', `Element codec result at index ${index} is invalid`)
    }
    values.push(value as Value)
    offset += bytesRead as number
  }
  if (offset !== bytes.byteLength) {
    failWire(factories, 'invalid-codec-result', 'Element codec did not consume its complete section')
  }
  return values
}

/** An injective codec for finite unsigned 32-bit integers. */
export const uint32Codec: ElementCodec<number> = {
  encode: (value) => {
    if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint32Codec accepts unsigned 32-bit integers')
    }
    const bytes = new Uint8Array(4)
    new DataView(bytes.buffer).setUint32(0, value, true)
    return bytes
  },
  decode: (bytes) => {
    if (bytes.byteLength < 4) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint32Codec input must contain four bytes')
    }
    return { value: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true), bytesRead: 4 }
  },
}

/** An injective codec for unsigned 64-bit bigints. */
export const uint64Codec: ElementCodec<bigint> = {
  encode: (value) => {
    if (typeof value !== 'bigint' || value < 0n || value > 0xffff_ffff_ffff_ffffn) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint64Codec accepts unsigned 64-bit bigints')
    }
    const bytes = new Uint8Array(8)
    new DataView(bytes.buffer).setBigUint64(0, value, true)
    return bytes
  },
  decode: (bytes) => {
    assertAvailable(bytes, 8, 'uint64Codec')
    return { value: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(0, true), bytesRead: 8 }
  },
}

/** A canonical IEEE-754 codec for JavaScript numbers. */
export const float64Codec: ElementCodec<number> = {
  encode: (value) => {
    if (typeof value !== 'number') {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'float64Codec accepts numbers')
    }
    const bytes = new Uint8Array(8)
    new DataView(bytes.buffer).setFloat64(0, value === 0 ? 0 : value, true)
    return bytes
  },
  decode: (bytes) => {
    assertAvailable(bytes, 8, 'float64Codec')
    return { value: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getFloat64(0, true), bytesRead: 8 }
  },
}

/** A length-prefixed, strict UTF-8 codec for strings. */
export const stringCodec: ElementCodec<string> = {
  encode: (value) => {
    if (typeof value !== 'string') {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'stringCodec accepts strings without unpaired surrogates')
    }
    return encodeBytes(encodeUtf8Strict(value))
  },
  decode: (bytes) => {
    const decoded = decodeBytes(bytes)
    try {
      return { value: decodeUtf8Strict(decoded.value), bytesRead: decoded.bytesRead }
    } catch {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'stringCodec input contains malformed UTF-8')
    }
  },
}

function encodeBytes(value: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(4 + value.byteLength)
  new DataView(bytes.buffer).setUint32(0, value.byteLength, true)
  bytes.set(value, 4)
  return bytes
}

function decodeBytes(bytes: Uint8Array): { readonly value: Uint8Array; readonly bytesRead: number } {
  assertAvailable(bytes, 4, 'stringCodec')
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true)
  assertAvailable(bytes, 4 + length, 'stringCodec')
  return { value: bytes.slice(4, 4 + length), bytesRead: 4 + length }
}

function assertAvailable(bytes: Uint8Array, byteLength: number, codec: string): void {
  if (byteLength > bytes.byteLength) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', `${codec} input is truncated`)
  }
}
