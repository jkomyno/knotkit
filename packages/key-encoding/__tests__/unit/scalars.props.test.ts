import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  compareBytes,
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
import { float64, int32, int64, keyBytes, keyString, uint32, uint64 } from './helpers/arbitraries'
import { codePointCompare, naturalCompare, referenceCompare } from './helpers/model'
import { attempt, rejectsOrAccepts } from './helpers/outcome'

const options = { seed: 9127, numRuns: 500 }

const sameBytes = (left: Uint8Array, right: Uint8Array): boolean => compareBytes(left, right) === 0

interface FixedCodec<T> {
  readonly values: fc.Arbitrary<T>
  readonly width: number
  readonly encode: (value: T) => Uint8Array
  readonly decode: (bytes: Uint8Array, offset?: number) => T
  readonly compare: (left: T, right: T) => number
}

function fixedCodecProperties<T extends number | bigint>(codec: FixedCodec<T>): void {
  it('preserves the value order under compareBytes', () => {
    fc.assert(
      fc.property(codec.values, codec.values, (left, right) => {
        expect(compareBytes(codec.encode(left), codec.encode(right))).toBe<unknown>(codec.compare(left, right))
      }),
      options,
    )
  })

  it('round-trips every value, with -0 read back as 0', () => {
    fc.assert(
      fc.property(codec.values, (value) => {
        const bytes = codec.encode(value)

        expect(bytes.byteLength).toBe(codec.width)
        expect(codec.decode(bytes)).toBe<unknown>(value === 0 ? 0 : value)
      }),
      options,
    )
  })

  it('decodes arbitrary bytes only to a value that re-encodes to those bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: codec.width + 2 }), fc.nat({ max: 2 }), (bytes, shift) => {
        const offset = Math.min(shift, bytes.byteLength)
        const window = bytes.subarray(offset, offset + codec.width)
        const outcome = attempt(() => codec.decode(bytes, offset))

        expect(rejectsOrAccepts(outcome, (value) => sameBytes(codec.encode(value), window))).toBe(true)
      }),
      options,
    )
  })
}

describe('encodeUint32Key', () => {
  fixedCodecProperties({
    values: uint32,
    width: 4,
    encode: encodeUint32Key,
    decode: decodeUint32Key,
    compare: naturalCompare,
  })
})

describe('encodeInt32Key', () => {
  fixedCodecProperties({
    values: int32,
    width: 4,
    encode: encodeInt32Key,
    decode: decodeInt32Key,
    compare: naturalCompare,
  })
})

describe('encodeUint64Key', () => {
  fixedCodecProperties({
    values: uint64,
    width: 8,
    encode: encodeUint64Key,
    decode: decodeUint64Key,
    compare: naturalCompare,
  })
})

describe('encodeInt64Key', () => {
  fixedCodecProperties({
    values: int64,
    width: 8,
    encode: encodeInt64Key,
    decode: decodeInt64Key,
    compare: naturalCompare,
  })
})

describe('encodeFloat64Key', () => {
  fixedCodecProperties({
    values: float64,
    width: 8,
    encode: encodeFloat64Key,
    decode: decodeFloat64Key,
    compare: naturalCompare,
  })
})

interface EscapedCodec<T> {
  readonly values: fc.Arbitrary<T>
  readonly encode: (value: T) => Uint8Array
  readonly decode: (bytes: Uint8Array, offset?: number) => readonly [T, number]
  readonly compare: (left: T, right: T) => number
  readonly same: (left: T, right: T) => boolean
}

function escapedCodecProperties<T extends Uint8Array | string>(codec: EscapedCodec<T>): void {
  it('preserves the value order under compareBytes, including prefixes', () => {
    fc.assert(
      fc.property(codec.values, codec.values, (left, right) => {
        expect(compareBytes(codec.encode(left), codec.encode(right))).toBe<unknown>(codec.compare(left, right))
      }),
      options,
    )
  })

  it('round-trips each key out of a concatenation, so the encoding is self-delimiting', () => {
    fc.assert(
      fc.property(codec.values, codec.values, (first, second) => {
        const head = codec.encode(first)
        const joined = Uint8Array.from([...head, ...codec.encode(second)])
        const [decodedFirst, next] = codec.decode(joined, 0)
        const [decodedSecond, end] = codec.decode(joined, next)

        expect(next).toBe(head.byteLength)
        expect(end).toBe(joined.byteLength)
        expect(codec.same(decodedFirst, first) && codec.same(decodedSecond, second)).toBe(true)
      }),
      options,
    )
  })

  it('decodes arbitrary bytes only to a value that re-encodes to the bytes it consumed', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 12 }), (bytes) => {
        const outcome = attempt(() => codec.decode(bytes, 0))

        expect(
          rejectsOrAccepts(outcome, ([value, next]) => sameBytes(codec.encode(value), bytes.subarray(0, next))),
        ).toBe(true)
      }),
      options,
    )
  })
}

describe('encodeBytesKey', () => {
  escapedCodecProperties({
    values: keyBytes,
    encode: encodeBytesKey,
    decode: decodeBytesKey,
    compare: referenceCompare,
    same: sameBytes,
  })
})

describe('encodeDescendingBytesKey', () => {
  escapedCodecProperties({
    values: keyBytes,
    encode: encodeDescendingBytesKey,
    decode: decodeDescendingBytesKey,
    compare: (left, right) => referenceCompare(right, left),
    same: sameBytes,
  })
})

describe('encodeStringKey', () => {
  escapedCodecProperties({
    values: keyString,
    encode: encodeStringKey,
    decode: decodeStringKey,
    compare: codePointCompare,
    same: (left, right) => left === right,
  })
})

describe('invertKeyBytes', () => {
  it('reverses the order of equal-length keys and undoes itself', () => {
    fc.assert(
      fc.property(fc.nat({ max: 6 }), (length) => {
        const same = fc.uint8Array({ minLength: length, maxLength: length })

        fc.assert(
          fc.property(same, same, (left, right) => {
            expect(compareBytes(invertKeyBytes(left), invertKeyBytes(right))).toBe(compareBytes(right, left))
            expect(invertKeyBytes(invertKeyBytes(left))).toEqual(left)
          }),
          { seed: length, numRuns: 50 },
        )
      }),
      { seed: 9127, numRuns: 7 },
    )
  })
})
