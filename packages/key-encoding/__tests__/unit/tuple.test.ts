import { describe, expect, it } from 'bun:test'
import { ViewBytes } from '../../../__tests__/view-bytes'
import type { KeyTuplePart } from '../../src'
import { KEY_TUPLE_PART_KINDS, compareBytes, decodeKeyTuple, encodeKeyTuple, encodeUint32Key } from '../../src'

const moduleName = 'knotkit/key-encoding'
const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values)
const invalidValue = expect.objectContaining({
  moduleName,
  _tag: 'InvalidInputError',
  code: 'INVALID_KEY_VALUE',
})
const parseError = (code: string): unknown => expect.objectContaining({ moduleName, _tag: 'ParseError', code })

describe('KEY_TUPLE_PART_KINDS', () => {
  it('lists the seven scalar kinds in tag order and is frozen', () => {
    expect(KEY_TUPLE_PART_KINDS).toEqual(['bytes', 'string', 'uint32', 'int32', 'uint64', 'int64', 'float64'])
    expect(Object.isFrozen(KEY_TUPLE_PART_KINDS)).toBe(true)
  })
})

describe('encodeKeyTuple', () => {
  it('prefixes each part with a tag naming its kind and direction', () => {
    expect(encodeKeyTuple([{ kind: 'uint32', value: 1 }])).toEqual(bytes(0x03, 0, 0, 0, 1))
    expect(encodeKeyTuple([{ kind: 'uint32', value: 1, direction: 'descending' }])).toEqual(
      bytes(0x83, 0xff, 0xff, 0xff, 0xfe),
    )
  })

  it('writes an empty tuple as no bytes', () => {
    expect(encodeKeyTuple([])).toEqual(bytes())
  })

  it('orders a tuple before every longer tuple it prefixes', () => {
    const short = encodeKeyTuple([{ kind: 'string', value: 'a' }])
    const long = encodeKeyTuple([
      { kind: 'string', value: 'a' },
      { kind: 'uint32', value: 0 },
    ])

    expect(compareBytes(short, long)).toBe(-1)
  })

  it('orders a longer descending byte string before its prefix', () => {
    const shorter = encodeKeyTuple([{ kind: 'bytes', value: bytes(1), direction: 'descending' }])
    const longer = encodeKeyTuple([{ kind: 'bytes', value: bytes(1, 0), direction: 'descending' }])

    expect(compareBytes(longer, shorter)).toBe(-1)
  })

  it('reuses the scalar payload for an ascending fixed-width part', () => {
    expect(encodeKeyTuple([{ kind: 'uint32', value: 7 }]).subarray(1)).toEqual(encodeUint32Key(7))
  })

  it.each([
    ['an unknown kind', [{ kind: 'boolean', value: true }]],
    ['an unknown direction', [{ kind: 'uint32', value: 1, direction: 'up' }]],
    ['a value outside its kind', [{ kind: 'int32', value: 2 ** 31 }]],
    ['a part that is not an object', [null]],
    ['a NaN float', [{ kind: 'float64', value: Number.NaN }]],
    ['an unpaired surrogate', [{ kind: 'string', value: '\udfff' }]],
  ])('rejects %s', (_, parts) => {
    expect(() => encodeKeyTuple(parts as unknown as KeyTuplePart[])).toThrowError(invalidValue)
  })

  it('rejects a value that is not an array', () => {
    expect(() => encodeKeyTuple('a' as unknown as KeyTuplePart[])).toThrowError(invalidValue)
  })
})

describe('decodeKeyTuple', () => {
  it('restores every kind in both directions with an explicit direction', () => {
    const parts: KeyTuplePart[] = [
      { kind: 'bytes', value: bytes(0, 1), direction: 'ascending' },
      { kind: 'string', value: 'ü\u0000', direction: 'descending' },
      { kind: 'uint32', value: 4_000_000_000, direction: 'descending' },
      { kind: 'int32', value: -5, direction: 'ascending' },
      { kind: 'uint64', value: 2n ** 64n - 1n, direction: 'ascending' },
      { kind: 'int64', value: -(2n ** 63n), direction: 'descending' },
      { kind: 'float64', value: -0.5, direction: 'descending' },
    ]
    const encoded = encodeKeyTuple(parts)
    const key = ViewBytes.from(encoded)

    expect(decodeKeyTuple(key)).toEqual(parts)
    expect([...key]).toEqual([...encoded])
  })

  it('fills in the ascending default', () => {
    expect(decodeKeyTuple(encodeKeyTuple([{ kind: 'int32', value: 3 }]))).toEqual([
      { kind: 'int32', value: 3, direction: 'ascending' },
    ])
  })

  it.each([0x00, 0x08, 0x80, 0xff])('rejects tag 0x%s', (tag) => {
    expect(() => decodeKeyTuple(bytes(tag, 0, 0, 0, 0))).toThrowError(parseError('UNKNOWN_PART_TAG'))
  })

  it('rejects a truncated fixed-width payload', () => {
    expect(() => decodeKeyTuple(bytes(0x05, 0, 0, 0))).toThrowError(parseError('TRUNCATED_KEY'))
  })

  it('rejects a byte string without its terminator', () => {
    expect(() => decodeKeyTuple(bytes(0x01, 7))).toThrowError(parseError('TRUNCATED_KEY'))
  })

  it('rejects a descending byte string with an ascending terminator', () => {
    expect(() => decodeKeyTuple(bytes(0x81, 0xfe, 0, 0))).toThrowError(parseError('TRUNCATED_KEY'))
  })

  it('rejects an invalid escape sequence', () => {
    expect(() => decodeKeyTuple(bytes(0x01, 0, 1, 0, 0))).toThrowError(parseError('INVALID_ESCAPE_SEQUENCE'))
  })

  it('rejects malformed UTF-8 in a string part', () => {
    expect(() => decodeKeyTuple(bytes(0x02, 0xff, 0, 0))).toThrowError(parseError('INVALID_UTF8'))
  })

  it('rejects a NaN float part', () => {
    expect(() => decodeKeyTuple(bytes(0x07, 0xff, 0xf8, 0, 0, 0, 0, 0, 0))).toThrowError(
      parseError('NON_CANONICAL_FLOAT64'),
    )
  })

  it('rejects bytes that are not a Uint8Array', () => {
    expect(() => decodeKeyTuple([3, 0, 0, 0, 1] as unknown as Uint8Array)).toThrowError(invalidValue)
  })
})
