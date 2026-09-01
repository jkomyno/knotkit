import { fc, test } from '@fast-check/vitest'
import { it } from 'vitest'
import {
  WireInvalidInputError,
  bytesCodec,
  decodeElements,
  encodeElements,
  float64Codec,
  stringCodec,
  uint32Codec,
  uint32VarintCodec,
  uint64Codec,
} from 'src'

import { failureFactories } from '../test-support'

test.prop([fc.array(fc.string())])('round-trips string codec runs', (values) => {
  const decoded = decodeElements(encodeElements(values, stringCodec), values.length, stringCodec, failureFactories)
  return JSON.stringify(decoded) === JSON.stringify(values)
})

test.prop([fc.array(fc.uint8Array())])('round-trips bytes codec runs', (values) => {
  const decoded = decodeElements(encodeElements(values, bytesCodec), values.length, bytesCodec, failureFactories)
  return decoded.every(
    (bytes, index) =>
      bytes.length === values[index].length && bytes.every((byte, offset) => byte === values[index][offset]),
  )
})

test.prop([fc.integer({ min: 0, max: 0xffff_ffff })])('round-trips uint32 values', (value) => {
  return uint32Codec.decode(uint32Codec.encode(value)).value === value
})

test.prop([fc.integer({ min: 0, max: 0xffff_ffff })])('round-trips canonical uint32 varints', (value) => {
  const encoded = uint32VarintCodec.encode(value)
  const decoded = uint32VarintCodec.decode(encoded)

  return decoded.value === value && decoded.bytesRead === encoded.byteLength
})

it.each([Uint8Array.of(), Uint8Array.of(0x80), Uint8Array.of(0x80, 0), Uint8Array.of(0xff, 0xff, 0xff, 0xff, 0x10)])(
  'rejects malformed uint32 varints',
  (bytes) => {
    expect(() => uint32VarintCodec.decode(bytes)).toThrow(WireInvalidInputError)
  },
)

test.prop([fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn })])('round-trips uint64 values', (value) => {
  return uint64Codec.decode(uint64Codec.encode(value)).value === value
})

test.prop([fc.double({ noDefaultInfinity: true, noNaN: true })])('round-trips finite float64 values', (value) => {
  return Object.is(float64Codec.decode(float64Codec.encode(value)).value, value === 0 ? 0 : value)
})
