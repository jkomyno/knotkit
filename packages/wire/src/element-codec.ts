import type { KnotkitError } from '@knotkit/errors'

import { WireInvalidInputError } from './errors'
import { failWire, type WireFailureFactories } from './guards'
import { decodeUtf8Strict, encodeUtf8Strict } from './internal/utf8'

/** An injective, pure byte codec supplied when a structure stores generic values. */
export interface ElementCodec<Value> {
  readonly encode: (value: Value) => Uint8Array
  readonly decode: (bytes: Uint8Array) => { readonly value: Value; readonly bytesRead: number }
}

/** Encode values as one contiguous codec run. */
export function encodeElements<Value>(values: readonly Value[], codec: ElementCodec<Value>): Uint8Array {
  const encoded = values.map((value) => codec.encode(value))
  if (encoded.some((bytes) => bytes.byteLength === 0)) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'Element codecs must emit at least one byte per value')
  }
  const byteLength = encoded.reduce((total, bytes) => total + bytes.byteLength, 0)
  const bytes = new Uint8Array(byteLength)
  let offset = 0
  for (const value of encoded) {
    bytes.set(value, offset)
    offset += value.byteLength
  }
  return bytes
}

/** Decode a bounded run into staging values before a structure is materialized. */
export function decodeElements<Value, Error extends KnotkitError>(
  bytes: Uint8Array,
  count: number,
  codec: ElementCodec<Value>,
  factories: WireFailureFactories<Error>,
  isValue?: (value: unknown) => value is Value,
): Value[] {
  const values: Value[] = []
  let offset = 0
  for (let index = 0; index < count; index += 1) {
    let decoded: ReturnType<ElementCodec<Value>['decode']>
    try {
      decoded = codec.decode(bytes.subarray(offset))
    } catch (error) {
      if (error instanceof WireInvalidInputError) {
        failWire(factories, 'invalid-codec-result', `Element codec failed at index ${index}: ${error.message}`)
      }
      throw error
    }
    if (
      !Number.isSafeInteger(decoded.bytesRead) ||
      decoded.bytesRead <= 0 ||
      decoded.bytesRead > bytes.byteLength - offset ||
      (isValue !== undefined && !isValue(decoded.value))
    ) {
      failWire(factories, 'invalid-codec-result', `Element codec result at index ${index} is invalid`)
    }
    values.push(decoded.value)
    offset += decoded.bytesRead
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

/** An injective unsigned LEB128 codec for unsigned 32-bit integers. */
export const uint32VarintCodec: ElementCodec<number> = {
  encode: (value) => {
    if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint32VarintCodec accepts unsigned 32-bit integers')
    }
    const bytes: number[] = []
    let remaining = value
    do {
      const next = remaining % 0x80
      remaining = Math.floor(remaining / 0x80)
      bytes.push(remaining === 0 ? next : next | 0x80)
    } while (remaining !== 0)
    return Uint8Array.from(bytes)
  },
  decode: (bytes) => {
    let value = 0
    let multiplier = 1
    for (let index = 0; index < Math.min(bytes.byteLength, 5); index += 1) {
      const byte = bytes[index]
      const payload = byte & 0x7f
      if (index === 4 && payload > 0x0f) {
        throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint32VarintCodec input exceeds uint32 range')
      }
      value += payload * multiplier
      if ((byte & 0x80) === 0) {
        if (index > 0 && payload === 0) {
          throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint32VarintCodec input is not canonical')
        }
        return { value, bytesRead: index + 1 }
      }
      multiplier *= 0x80
    }
    throw new WireInvalidInputError('INVALID_ARGUMENT', 'uint32VarintCodec input is truncated')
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

/** A length-prefixed codec for arbitrary bytes. */
export const bytesCodec: ElementCodec<Uint8Array> = {
  encode: (value) => {
    if (!(value instanceof Uint8Array) || value.byteLength > 0xffff_ffff) {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'bytesCodec accepts Uint8Array values')
    }
    const bytes = new Uint8Array(4 + value.byteLength)
    new DataView(bytes.buffer).setUint32(0, value.byteLength, true)
    bytes.set(value, 4)
    return bytes
  },
  decode: (bytes) => {
    assertAvailable(bytes, 4, 'bytesCodec')
    const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true)
    assertAvailable(bytes, 4 + length, 'bytesCodec')
    return { value: bytes.slice(4, 4 + length), bytesRead: 4 + length }
  },
}

/** A length-prefixed, strict UTF-8 codec for strings. */
export const stringCodec: ElementCodec<string> = {
  encode: (value) => {
    if (typeof value !== 'string') {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'stringCodec accepts strings without unpaired surrogates')
    }
    return bytesCodec.encode(encodeUtf8Strict(value))
  },
  decode: (bytes) => {
    const decoded = bytesCodec.decode(bytes)
    try {
      return { value: decodeUtf8Strict(decoded.value), bytesRead: decoded.bytesRead }
    } catch {
      throw new WireInvalidInputError('INVALID_ARGUMENT', 'stringCodec input contains malformed UTF-8')
    }
  },
}

function assertAvailable(bytes: Uint8Array, byteLength: number, codec: string): void {
  if (byteLength > bytes.byteLength) {
    throw new WireInvalidInputError('INVALID_ARGUMENT', `${codec} input is truncated`)
  }
}
