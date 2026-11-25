import fc from 'fast-check'

/** Short keys over a four-byte alphabet, including the empty key, so generated sets repeat keys and share prefixes. */
export const keyBytes: fc.Arbitrary<Uint8Array> = fc
  .array(fc.constantFrom(0x00, 0x01, 0x7f, 0xff), { maxLength: 6 })
  .map((bytes) => Uint8Array.from(bytes))

/** Key lists of up to 300 entries, repeats included. */
export const keyLists: fc.Arbitrary<Uint8Array[]> = fc.array(fc.oneof(keyBytes, fc.uint8Array({ maxLength: 24 })), {
  maxLength: 300,
})

export const seeds: fc.Arbitrary<bigint> = fc.bigInt({ min: 0n, max: (1n << 64n) - 1n })
