import { fc, test } from '@fast-check/vitest'
import { describe, expect, it } from 'vitest'
import {
  bytesCodec,
  decodeElements,
  encodeElements,
  float64Codec,
  isElementCodec,
  stringCodec,
  uint32Codec,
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

test.prop([fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn })])('round-trips uint64 values', (value) => {
  return uint64Codec.decode(uint64Codec.encode(value)).value === value
})

test.prop([fc.double({ noDefaultInfinity: true, noNaN: true })])('round-trips finite float64 values', (value) => {
  return Object.is(float64Codec.decode(float64Codec.encode(value)).value, value === 0 ? 0 : value)
})

describe('isElementCodec', () => {
  it('recognizes the complete callable codec shape', () => {
    expect(isElementCodec(stringCodec)).toBe(true)
    expect(isElementCodec({ encode: stringCodec.encode })).toBe(false)
    expect(isElementCodec(null)).toBe(false)
  })
})
