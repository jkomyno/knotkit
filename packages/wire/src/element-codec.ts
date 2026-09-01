import type { KnotkitError } from '@knotkit/errors'

import { WireInvalidInputError } from './errors'
import { failWire, type WireFailureFactories } from './guards'

/** An injective, pure byte codec supplied when a structure stores generic values. */
export interface ElementCodec<Value> {
  readonly encode: (value: Value) => Uint8Array
  readonly decode: (bytes: Uint8Array) => { readonly value: Value; readonly bytesRead: number }
}

/** Encode values as one contiguous codec run. */
export function encodeElements<Value>(values: readonly Value[], codec: ElementCodec<Value>): Uint8Array {
  const encoded = values.map((value) => codec.encode(value))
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
    const decoded = codec.decode(bytes.subarray(offset))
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
