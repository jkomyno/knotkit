import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { ViewBytes } from '../../../__tests__/view-bytes'
import {
  KeyEncodingInvalidInputError,
  KeyEncodingParseError,
  decodeBytesKey,
  decodeDescendingBytesKey,
  decodeFloat64Key,
  decodeInt32Key,
  decodeInt64Key,
  decodeStringKey,
  decodeUint32Key,
  decodeUint64Key,
  encodeBytesKey,
  encodeDescendingBytesKey,
  encodeFloat64Key,
  encodeInt32Key,
  encodeInt64Key,
  encodeStringKey,
  encodeUint32Key,
  encodeUint64Key,
  invertKeyBytes,
} from '../../src'
import { referenceCompare } from './helpers/model'

const moduleName = 'knotkit/key-encoding'
const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values)
const invalidValue = expect.objectContaining({
  moduleName,
  _tag: 'InvalidInputError',
  code: 'INVALID_KEY_VALUE',
})
const invalidOffset = expect.objectContaining({
  moduleName,
  _tag: 'InvalidInputError',
  code: 'INVALID_OFFSET',
})
const parseError = (code: string): unknown => expect.objectContaining({ moduleName, _tag: 'ParseError', code })

describe('encodeUint32Key', () => {
  it('writes four big-endian bytes', () => {
    expect(encodeUint32Key(0x0102_0304)).toEqual(bytes(1, 2, 3, 4))
    expect(encodeUint32Key(0xffff_ffff)).toEqual(bytes(0xff, 0xff, 0xff, 0xff))
  })

  it.each([-1, 2 ** 32, 1.5, Number.NaN, '1'])('rejects %s', (value) => {
    expect(() => encodeUint32Key(value as number)).toThrowError(invalidValue)
  })
})

describe('decodeUint32Key', () => {
  it('reads at an offset and ignores bytes after the key', () => {
    expect(decodeUint32Key(bytes(9, 0, 0, 1, 0, 7), 1)).toBe(256)
  })

  it('reports a truncated key', () => {
    expect(() => decodeUint32Key(bytes(1, 2, 3))).toThrowError(parseError('TRUNCATED_KEY'))
  })

  it('reads the whole array as one key when the offset is omitted', () => {
    expect(() => decodeUint32Key(bytes(0, 0, 0, 1, 0))).toThrowError(parseError('TRAILING_BYTES'))
    expect(decodeUint32Key(bytes(0, 0, 0, 1, 0), 0)).toBe(1)
  })

  it.each([-1, 1.5, 5, Number.NaN])('rejects offset %s', (offset) => {
    expect(() => decodeUint32Key(bytes(1, 2, 3, 4), offset)).toThrowError(invalidOffset)
  })

  it('rejects bytes that are not a Uint8Array', () => {
    expect(() => decodeUint32Key([0, 0, 0, 1] as unknown as Uint8Array)).toThrowError(invalidValue)
  })
})

describe('encodeInt32Key', () => {
  it('flips the sign bit so negative values sort first', () => {
    expect(encodeInt32Key(-(2 ** 31))).toEqual(bytes(0, 0, 0, 0))
    expect(encodeInt32Key(-1)).toEqual(bytes(0x7f, 0xff, 0xff, 0xff))
    expect(encodeInt32Key(0)).toEqual(bytes(0x80, 0, 0, 0))
    expect(encodeInt32Key(2 ** 31 - 1)).toEqual(bytes(0xff, 0xff, 0xff, 0xff))
  })

  it.each([2 ** 31, -(2 ** 31) - 1, 0.5])('rejects %s', (value) => {
    expect(() => encodeInt32Key(value)).toThrowError(invalidValue)
  })
})

describe('decodeInt32Key', () => {
  it('restores the extremes', () => {
    expect(decodeInt32Key(encodeInt32Key(-(2 ** 31)))).toBe(-(2 ** 31))
    expect(decodeInt32Key(encodeInt32Key(2 ** 31 - 1))).toBe(2 ** 31 - 1)
  })
})

describe('encodeUint64Key', () => {
  it('writes eight big-endian bytes', () => {
    expect(encodeUint64Key(0x0102_0304_0506_0708n)).toEqual(bytes(1, 2, 3, 4, 5, 6, 7, 8))
  })

  it.each([-1n, 2n ** 64n, 1])('rejects %s', (value) => {
    expect(() => encodeUint64Key(value as bigint)).toThrowError(invalidValue)
  })
})

describe('decodeUint64Key', () => {
  it('restores the largest value', () => {
    expect(decodeUint64Key(encodeUint64Key(2n ** 64n - 1n))).toBe(2n ** 64n - 1n)
  })

  it('reports a truncated key', () => {
    expect(() => decodeUint64Key(bytes(1, 2, 3, 4, 5, 6, 7))).toThrowError(parseError('TRUNCATED_KEY'))
  })
})

describe('encodeInt64Key', () => {
  it('flips the sign bit so negative values sort first', () => {
    expect(encodeInt64Key(-(2n ** 63n))).toEqual(new Uint8Array(8))
    expect(encodeInt64Key(0n)).toEqual(bytes(0x80, 0, 0, 0, 0, 0, 0, 0))
  })

  it.each([2n ** 63n, -(2n ** 63n) - 1n, 0])('rejects %s', (value) => {
    expect(() => encodeInt64Key(value as bigint)).toThrowError(invalidValue)
  })
})

describe('decodeInt64Key', () => {
  it('restores the extremes', () => {
    expect(decodeInt64Key(encodeInt64Key(-(2n ** 63n)))).toBe(-(2n ** 63n))
    expect(decodeInt64Key(encodeInt64Key(2n ** 63n - 1n))).toBe(2n ** 63n - 1n)
  })
})

describe('encodeFloat64Key', () => {
  it('writes negative zero as positive zero', () => {
    expect(encodeFloat64Key(-0)).toEqual(encodeFloat64Key(0))
    expect(encodeFloat64Key(0)).toEqual(bytes(0x80, 0, 0, 0, 0, 0, 0, 0))
  })

  it('orders the infinities and subnormals around zero', () => {
    const values = [-Infinity, -Number.MAX_VALUE, -1, -Number.MIN_VALUE, 0, Number.MIN_VALUE, 1, Infinity]
    const keys = values.map(encodeFloat64Key)

    for (let index = 1; index < keys.length; index += 1) {
      expect(referenceCompare(keys[index - 1], keys[index])).toBe(-1)
    }
  })

  it.each([Number.NaN, '1', 1n])('rejects %s', (value) => {
    expect(() => encodeFloat64Key(value as number)).toThrowError(invalidValue)
  })
})

describe('decodeFloat64Key', () => {
  it('preserves the encoded key when its slice returns a view', () => {
    const encoded = encodeFloat64Key(1)
    const key = ViewBytes.from(encoded)

    expect(decodeFloat64Key(key)).toBe(1)
    expect([...key]).toEqual([...encoded])
  })

  it('restores the infinities and the smallest subnormal', () => {
    for (const value of [-Infinity, Infinity, Number.MIN_VALUE, -Number.MIN_VALUE]) {
      expect(decodeFloat64Key(encodeFloat64Key(value))).toBe(value)
    }
  })

  it('rejects a NaN bit pattern', () => {
    expect(() => decodeFloat64Key(bytes(0xff, 0xf8, 0, 0, 0, 0, 0, 0))).toThrowError(
      parseError('NON_CANONICAL_FLOAT64'),
    )
  })

  it('rejects the negative-zero bit pattern no encoder writes', () => {
    expect(() => decodeFloat64Key(bytes(0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff))).toThrowError(
      parseError('NON_CANONICAL_FLOAT64'),
    )
  })
})

describe('encodeBytesKey', () => {
  it('escapes each zero byte and appends the terminator', () => {
    expect(encodeBytesKey(bytes(1, 0, 2))).toEqual(bytes(1, 0, 0xff, 2, 0, 0))
    expect(encodeBytesKey(bytes())).toEqual(bytes(0, 0))
  })

  it('orders a prefix before its extension by zero', () => {
    expect(referenceCompare(encodeBytesKey(bytes(1)), encodeBytesKey(bytes(1, 0)))).toBe(-1)
  })

  it('rejects a value that is not a Uint8Array', () => {
    expect(() => encodeBytesKey('a' as unknown as Uint8Array)).toThrowError(invalidValue)
  })
})

describe('decodeBytesKey', () => {
  it('returns the value and the offset after the terminator', () => {
    const [value, nextOffset] = decodeBytesKey(bytes(7, 1, 0, 0xff, 0, 0, 9), 1)

    expect(value).toEqual(bytes(1, 0))
    expect(nextOffset).toBe(6)
  })

  it('reports a missing terminator', () => {
    expect(() => decodeBytesKey(bytes(1, 2))).toThrowError(parseError('TRUNCATED_KEY'))
    expect(() => decodeBytesKey(bytes(1, 0))).toThrowError(parseError('TRUNCATED_KEY'))
  })

  it('reports bytes after the terminator when the offset is omitted', () => {
    expect(() => decodeBytesKey(bytes(1, 0, 0, 2))).toThrowError(parseError('TRAILING_BYTES'))
  })

  it('reports an escape followed by neither 0xff nor 0x00', () => {
    expect(() => decodeBytesKey(bytes(1, 0, 5, 0, 0))).toThrowError(parseError('INVALID_ESCAPE_SEQUENCE'))
  })

  it('reports a truncated key at the end offset', () => {
    expect(() => decodeBytesKey(bytes(0, 0), 2)).toThrowError(parseError('TRUNCATED_KEY'))
  })
})

describe('encodeStringKey', () => {
  it('encodes UTF-8 under the bytes escape', () => {
    expect(encodeStringKey('a\u0000é')).toEqual(bytes(0x61, 0, 0xff, 0xc3, 0xa9, 0, 0))
  })

  it.each(['\ud800', 'a\udc00', '\ud800a'])('rejects the unpaired surrogate in %j', (value) => {
    expect(() => encodeStringKey(value)).toThrowError(invalidValue)
  })
})

describe('decodeStringKey', () => {
  it('keeps a leading byte order mark', () => {
    expect(decodeStringKey(encodeStringKey('﻿a'))[0]).toBe('﻿a')
  })

  it.each([
    ['a lone continuation byte', [0x80]],
    ['an encoded surrogate', [0xed, 0xa0, 0x80]],
    ['an overlong encoding', [0xc0, 0x80]],
  ])('rejects %s', (_, payload) => {
    expect(() => decodeStringKey(encodeBytesKey(Uint8Array.from(payload)))).toThrowError(parseError('INVALID_UTF8'))
  })
})

describe('invertKeyBytes', () => {
  it('complements every byte into a new array', () => {
    const input = bytes(0, 0x0f, 0xff)
    const inverted = invertKeyBytes(input)

    expect(inverted).toEqual(bytes(0xff, 0xf0, 0))
    expect(input).toEqual(bytes(0, 0x0f, 0xff))
  })
})

describe('encodeDescendingBytesKey', () => {
  it('complements the escaped encoding', () => {
    expect(encodeDescendingBytesKey(bytes(1, 0))).toEqual(bytes(0xfe, 0xff, 0, 0xff, 0xff))
  })

  it('orders an extension before its prefix', () => {
    expect(referenceCompare(encodeDescendingBytesKey(bytes(1, 0)), encodeDescendingBytesKey(bytes(1)))).toBe(-1)
  })
})

describe('decodeDescendingBytesKey', () => {
  it('returns the value and the offset after the terminator', () => {
    const [value, nextOffset] = decodeDescendingBytesKey(encodeDescendingBytesKey(bytes(0, 0, 3)))

    expect(value).toEqual(bytes(0, 0, 3))
    expect(nextOffset).toBe(7)
  })

  it('reports an invalid escape in the complemented stream', () => {
    expect(() => decodeDescendingBytesKey(bytes(0xff, 0x10))).toThrowError(parseError('INVALID_ESCAPE_SEQUENCE'))
  })
})

describe('KeyEncodingInvalidInputError', () => {
  it('is the class every invalid input throws', () => {
    expect(captureError(() => encodeUint32Key(-1))).toBeInstanceOf(KeyEncodingInvalidInputError)
  })
})

describe('KeyEncodingParseError', () => {
  it('is the class every malformed key throws', () => {
    expect(captureError(() => decodeUint32Key(bytes()))).toBeInstanceOf(KeyEncodingParseError)
  })
})
