import { fc, test } from '@fast-check/vitest'
import { describe, expect, it } from 'vitest'
import {
  decodeElements,
  encodeElements,
  float64Codec,
  isElementCodec,
  stringCodec,
  uint32Codec,
  uint64Codec,
  type WireInvalidInputError,
} from 'src'

import { failureFactories } from '../test-support'

test.prop([fc.array(fc.string())])('round-trips string codec runs', (values) => {
  const decoded = decodeElements(encodeElements(values, stringCodec), values.length, stringCodec, failureFactories)
  return JSON.stringify(decoded) === JSON.stringify(values)
})

test.prop([fc.integer({ min: 0, max: 0xffff_ffff })])('round-trips uint32 values', (value) => {
  const encoded = uint32Codec.encode(value)
  const decoded = uint32Codec.decode(encoded)
  return decoded.value === value && decoded.bytesRead === encoded.byteLength
})

test.prop([fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn })])('round-trips uint64 values', (value) => {
  const encoded = uint64Codec.encode(value)
  const decoded = uint64Codec.decode(encoded)
  return decoded.value === value && decoded.bytesRead === encoded.byteLength
})

test.prop([fc.double()])('round-trips canonicalized float64 values', (value) => {
  const encoded = float64Codec.encode(value)
  const decoded = float64Codec.decode(encoded)
  return sameValueZero(decoded.value, value === 0 ? 0 : value) && decoded.bytesRead === encoded.byteLength
})

test.prop([fc.string(), fc.string()])('string codec is injective', (left, right) => {
  return sameValueZero(left, right) || !equalBytes(stringCodec.encode(left), stringCodec.encode(right))
})

test.prop([fc.integer({ min: 0, max: 0xffff_ffff }), fc.integer({ min: 0, max: 0xffff_ffff })])(
  'uint32 codec is injective',
  (left, right) => sameValueZero(left, right) || !equalBytes(uint32Codec.encode(left), uint32Codec.encode(right)),
)

test.prop([fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }), fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn })])(
  'uint64 codec is injective',
  (left, right) => {
    return sameValueZero(left, right) || !equalBytes(uint64Codec.encode(left), uint64Codec.encode(right))
  },
)

test.prop([fc.double(), fc.double()])('float64 codec is injective under SameValueZero', (left, right) => {
  return sameValueZero(left, right) || !equalBytes(float64Codec.encode(left), float64Codec.encode(right))
})

describe('decodeElements', () => {
  it.each([null, undefined, 1, 'value'])('maps a %s codec result to the package failure', (result) => {
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => result,
    } as unknown as typeof uint32Codec

    expect(() => decodeElements(Uint8Array.of(1), 1, codec, failureFactories)).toThrow(/codec result/i)
  })

  it('maps a thrown codec error to the package failure', () => {
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => {
        throw new Error('foreign failure')
      },
    }

    expect(() => decodeElements(Uint8Array.of(1), 1, codec, failureFactories)).toThrow(/foreign failure/i)
  })

  it.each([
    ['zero bytes', 0, Uint8Array.of(1)],
    ['too few bytes', 1, Uint8Array.of(1, 2)],
    ['too many bytes', 2, Uint8Array.of(1)],
  ])('rejects a codec that consumes %s', (_description, bytesRead, bytes) => {
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => ({ value: 1, bytesRead }),
    }

    expect(() => decodeElements(bytes, 1, codec, failureFactories)).toThrow(/codec/i)
  })
})

describe('isElementCodec', () => {
  it('recognizes the complete callable codec shape', () => {
    expect(isElementCodec(stringCodec)).toBe(true)
    expect(isElementCodec({ encode: stringCodec.encode })).toBe(false)
    expect(isElementCodec(null)).toBe(false)
  })
})

describe('stringCodec', () => {
  it('propagates INVALID_STRING for an unpaired surrogate', () => {
    expect(() => stringCodec.encode('\ud800')).toThrow(
      expect.objectContaining<Partial<WireInvalidInputError>>({ code: 'INVALID_STRING' }),
    )
  })
})

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

function sameValueZero(left: unknown, right: unknown): boolean {
  return left === right || (left !== left && right !== right)
}
