import fc from 'fast-check'
import type { KeyDirection, KeyTuplePart, KeyTuplePartKind, KeyTuplePartValueByKind } from '../../../src'
import { KEY_TUPLE_PART_KINDS } from '../../../src'

/** Bytes biased toward the values the escape encoding treats specially, so prefixes and ties occur often. */
export const keyBytes: fc.Arbitrary<Uint8Array> = fc
  .array(fc.oneof(fc.constantFrom(0x00, 0x01, 0xfe, 0xff), fc.integer({ min: 0, max: 0xff })), { maxLength: 6 })
  .map((values) => Uint8Array.from(values))

/** Well-formed strings mixing ASCII, NUL, BMP, astral, and the top of the BMP, where UTF-16 and code point order part. */
export const keyString: fc.Arbitrary<string> = fc.oneof(
  fc.string({
    unit: fc.constantFrom('a', 'b', '\u0000', 'é', '￿', '😀', '﻿'),
    maxLength: 4,
  }),
  fc.string({ unit: 'binary', maxLength: 6 }),
)

export const uint32: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 3 }),
  fc.integer({ min: 0, max: 0xffff_ffff }),
  fc.constant(0xffff_ffff),
)

export const int32: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -2, max: 2 }),
  fc.integer({ min: -(2 ** 31), max: 2 ** 31 - 1 }),
  fc.constantFrom(-(2 ** 31), 2 ** 31 - 1),
)

export const uint64: fc.Arbitrary<bigint> = fc.oneof(
  fc.bigInt({ min: 0n, max: 3n }),
  fc.bigInt({ min: 0n, max: 2n ** 64n - 1n }),
  fc.constant(2n ** 64n - 1n),
)

export const int64: fc.Arbitrary<bigint> = fc.oneof(
  fc.bigInt({ min: -2n, max: 2n }),
  fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }),
  fc.constantFrom(-(2n ** 63n), 2n ** 63n - 1n),
)

export const float64: fc.Arbitrary<number> = fc.oneof(
  fc.double({ noNaN: true }),
  fc.constantFrom(-0, 0, -Infinity, Infinity, Number.MIN_VALUE, -Number.MIN_VALUE, 1, -1),
)

const VALUES: {
  readonly [K in KeyTuplePartKind]: fc.Arbitrary<KeyTuplePartValueByKind[K]>
} = {
  bytes: keyBytes,
  string: keyString,
  uint32,
  int32,
  uint64,
  int64,
  float64,
}

export interface PartSchema {
  readonly kind: KeyTuplePartKind
  readonly direction: KeyDirection
}

export const partSchema: fc.Arbitrary<PartSchema> = fc.record({
  kind: fc.constantFrom(...KEY_TUPLE_PART_KINDS),
  direction: fc.constantFrom<KeyDirection>('ascending', 'descending'),
})

/** One value for each schema position, as a tuple whose length may stop short of the schema. */
export function tupleFor(schema: readonly PartSchema[]): fc.Arbitrary<KeyTuplePart[]> {
  return fc
    .integer({ min: 0, max: schema.length })
    .chain((length) =>
      fc.tuple(
        ...schema
          .slice(0, length)
          .map(({ kind, direction }) =>
            (VALUES[kind] as fc.Arbitrary<unknown>).map((value) => ({ kind, value, direction }) as KeyTuplePart),
          ),
      ),
    )
}

/** Any tuple over any schema. */
export const keyTuple: fc.Arbitrary<KeyTuplePart[]> = fc
  .array(partSchema, { maxLength: 5 })
  .chain((schema) => tupleFor(schema))
