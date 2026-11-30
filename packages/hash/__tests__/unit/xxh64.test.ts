import fc from 'fast-check'
import { HashInvalidInputError, xxh64 } from '../../src'
import { describe, expect, it, test } from 'bun:test'
import createReferenceXxh64 from 'xxhash-wasm'

const { h64Raw: referenceXxh64 } = await createReferenceXxh64()
const REFERENCE_SEEDS = [0n, 0x0123_4567_89ab_cdefn, (1n << 64n) - 1n] as const

describe('xxh64', () => {
  it.each([
    ['', 0xef46_db37_51d8_e999n],
    ['a', 0xd24e_c4f1_a98c_6e5bn],
    ['abc', 0x44bc_2cf5_ad77_0999n],
    ['hello', 0x26c7_827d_889f_6da3n],
  ])('matches the reference vector for %j', (input, expected) => {
    expect(xxh64().string(input)).toBe(expected)
  })

  test('has the same one-shot and chunked digest', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 256 }), (input) => {
        const state = xxh64().create()

        for (let offset = 0; offset < input.length; offset += 7) {
          state.update(input.subarray(offset, offset + 7))
        }

        return state.digest() === xxh64().bytes(input)
      }),
    )
  })

  test('matches the independent xxhash-wasm oracle at every seed', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 4_160 }),
        fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }),
        (input, seed) => xxh64(seed).bytes(input) === referenceXxh64(input, seed),
      ),
    )
  })

  it.each([0, 1, 7, 8, 9, 15, 16, 17, 23, 24, 25, 31, 32, 33, 63, 64, 65, 4_160])(
    'matches the oracle at the %i-byte boundary',
    (length) => {
      const input = Uint8Array.from({ length }, (_, index) => (index * 131 + length) & 0xff)

      for (const seed of REFERENCE_SEEDS) {
        expect(xxh64(seed).bytes(input)).toBe(referenceXxh64(input, seed))
      }
    },
  )

  it('uses the reference big-endian output projection', () => {
    const hash = xxh64()
    const digest = hash.bytes(new Uint8Array())

    expect(hash.encode(digest)).toEqual(Uint8Array.of(0xef, 0x46, 0xdb, 0x37, 0x51, 0xd8, 0xe9, 0x99))
    expect(hash.encodeHex(digest)).toBe('ef46db3751d8e999')
  })

  it('validates its persisted seed', () => {
    expect(() => xxh64(-1n)).toThrow(HashInvalidInputError)
    expect(() => xxh64(1 as unknown as bigint)).toThrow(expect.objectContaining({ code: 'INVALID_SEED' }))
  })
})
