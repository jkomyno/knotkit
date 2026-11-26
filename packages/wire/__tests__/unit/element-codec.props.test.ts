import fc from 'fast-check'
import { describe, expect, it, test } from 'vitest'
import {
  decodeElements,
  type ElementCodec,
  encodeElements,
  encodeInjectiveElements,
  float64Codec,
  isElementCodec,
  stringCodec,
  uint32Codec,
  uint64Codec,
  WireInvalidInputError,
} from '../../src'

import { failureFactories } from '../test-support'

test('round-trips string codec runs', () => {
  fc.assert(
    fc.property(fc.array(fc.string()), (values) => {
      const decoded = decodeElements(encodeElements(values, stringCodec), values.length, stringCodec, failureFactories)

      return JSON.stringify(decoded) === JSON.stringify(values)
    }),
  )
})

test('round-trips uint32 values', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffff_ffff }), (value) => {
      const encoded = uint32Codec.encode(value)
      const decoded = uint32Codec.decode(encoded)

      return decoded.value === value && decoded.bytesRead === encoded.byteLength
    }),
  )
})

test('round-trips uint64 values', () => {
  fc.assert(
    fc.property(fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }), (value) => {
      const encoded = uint64Codec.encode(value)
      const decoded = uint64Codec.decode(encoded)

      return decoded.value === value && decoded.bytesRead === encoded.byteLength
    }),
  )
})

test('round-trips canonicalized float64 values', () => {
  fc.assert(
    fc.property(fc.double(), (value) => {
      const encoded = float64Codec.encode(value)
      const decoded = float64Codec.decode(encoded)

      return sameValueZero(decoded.value, value === 0 ? 0 : value) && decoded.bytesRead === encoded.byteLength
    }),
  )
})

test('string codec is injective', () => {
  fc.assert(
    fc.property(fc.string(), fc.string(), (left, right) => {
      return sameValueZero(left, right) || !equalBytes(stringCodec.encode(left), stringCodec.encode(right))
    }),
  )
})

test('uint32 codec is injective', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffff_ffff }),
      fc.integer({ min: 0, max: 0xffff_ffff }),
      (left, right) => sameValueZero(left, right) || !equalBytes(uint32Codec.encode(left), uint32Codec.encode(right)),
    ),
  )
})

test('uint64 codec is injective', () => {
  fc.assert(
    fc.property(
      fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }),
      fc.bigInt({ min: 0n, max: 0xffff_ffff_ffff_ffffn }),
      (left, right) => {
        return sameValueZero(left, right) || !equalBytes(uint64Codec.encode(left), uint64Codec.encode(right))
      },
    ),
  )
})

test('float64 codec is injective under SameValueZero', () => {
  fc.assert(
    fc.property(fc.double(), fc.double(), (left, right) => {
      return sameValueZero(left, right) || !equalBytes(float64Codec.encode(left), float64Codec.encode(right))
    }),
  )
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

test('accepts the shipped uint32 codec over distinct values', () => {
  fc.assert(
    fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 0xffff_ffff })), (values) => {
      return equalBytes(encodeInjectiveElements(values, uint32Codec), encodeElements(values, uint32Codec))
    }),
  )
})

test('rejects a codec that collapses every value to one encoding', () => {
  fc.assert(
    fc.property(fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { minLength: 2 }), (values) => {
      const constantCodec: ElementCodec<number> = {
        encode: () => Uint8Array.of(7),
        decode: () => ({ value: 7, bytesRead: 1 }),
      }

      try {
        encodeInjectiveElements(values, constantCodec)
        return false
      } catch (error) {
        return error instanceof WireInvalidInputError && error.code === 'NON_INJECTIVE_CODEC'
      }
    }),
  )
})

describe('encodeInjectiveElements', () => {
  it('emits the same run as encodeElements for distinct values', () => {
    const values = ['alpha', 'beta', 'gamma']

    expect(encodeInjectiveElements(values, stringCodec)).toEqual(encodeElements(values, stringCodec))
  })

  it('rejects distinct values that encode to identical bytes', () => {
    const constantCodec: ElementCodec<number> = {
      encode: () => Uint8Array.of(1),
      decode: () => ({ value: 1, bytesRead: 1 }),
    }

    expect(() => encodeInjectiveElements([1, 2], constantCodec)).toThrow(
      expect.objectContaining<Partial<WireInvalidInputError>>({ code: 'NON_INJECTIVE_CODEC' }),
    )
  })

  it('rejects a repeated value without equals and accepts it under SameValueZero', () => {
    const values = ['alpha', 'alpha']

    expect(() => encodeInjectiveElements(values, stringCodec)).toThrow(/identical bytes/i)
    expect(encodeInjectiveElements(values, stringCodec, { equals: sameValueZero })).toEqual(
      encodeElements(values, stringCodec),
    )
  })

  it('rejects a codec that emits no bytes', () => {
    const emptyCodec: ElementCodec<number> = {
      encode: () => new Uint8Array(0),
      decode: () => ({ value: 1, bytesRead: 1 }),
    }

    expect(() => encodeInjectiveElements([1], emptyCodec)).toThrow(
      expect.objectContaining<Partial<WireInvalidInputError>>({ code: 'NON_INJECTIVE_CODEC' }),
    )
  })

  it('maps a non-Uint8Array result and a foreign throw to INVALID_CODEC_RESULT', () => {
    const foreignCodec = {
      encode: () => 'bytes',
      decode: () => ({ value: 1, bytesRead: 1 }),
    } as unknown as ElementCodec<number>
    const throwingCodec: ElementCodec<number> = {
      encode: () => {
        throw new Error('foreign failure')
      },
      decode: () => ({ value: 1, bytesRead: 1 }),
    }

    expect(() => encodeInjectiveElements([1], foreignCodec)).toThrow(
      expect.objectContaining<Partial<WireInvalidInputError>>({ code: 'INVALID_CODEC_RESULT' }),
    )
    expect(() => encodeInjectiveElements([1], throwingCodec)).toThrow(/foreign failure/i)
  })

  it('propagates a knotkit error thrown by the codec unchanged', () => {
    expect(() => encodeInjectiveElements([-1], uint32Codec)).toThrow(
      expect.objectContaining<Partial<WireInvalidInputError>>({ code: 'INVALID_ARGUMENT' }),
    )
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
