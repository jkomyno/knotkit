import fc from 'fast-check'
import { encodeUtf8 } from '../../src/internal/utf8'
import { describe, expect, it, test } from 'bun:test'

const string16bits = fc
  .array(fc.integer({ min: 0, max: 0xffff }), { maxLength: 128 })
  .map((codeUnits) => String.fromCharCode(...codeUnits))

function encoded(input: string): Uint8Array {
  const chunks: number[] = []

  encodeUtf8(input, (bytes, length) => {
    chunks.push(...bytes.subarray(0, length))
  })
  return Uint8Array.from(chunks)
}

describe('encodeUtf8', () => {
  test('encodes ASCII without changing bytes', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary-ascii' }), (input) => {
        return encoded(input).every((byte, index) => byte === new TextEncoder().encode(input)[index])
      }),
    )
  })

  test('matches TextEncoder for all UTF-16 strings', () => {
    fc.assert(
      fc.property(string16bits, (input) => {
        const expected = new TextEncoder().encode(input)
        const actual = encoded(input)

        return actual.length === expected.length && actual.every((byte, index) => byte === expected[index])
      }),
    )
  })

  it('replaces unpaired surrogates with U+FFFD', () => {
    expect(encoded('\ud800a\udc00')).toEqual(new TextEncoder().encode('\ud800a\udc00'))
  })
})
