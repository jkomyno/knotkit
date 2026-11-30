import fc from 'fast-check'
import { HashInvalidInputError } from '../../src'
import { createScalarHash } from '../../src/internal/scalar-hash'
import type { DigestProjection, ScalarKernel } from '../../src/internal/scalar-hash'
import { describe, expect, it, test } from 'bun:test'

const uint32 = fc.integer({ min: 0, max: 0xffff_ffff })
const string16bits = fc
  .array(fc.integer({ min: 0, max: 0xffff }), { maxLength: 128 })
  .map((codeUnits) => String.fromCharCode(...codeUnits))

interface SumState {
  sum: number
}

const sumKernel: ScalarKernel<SumState> = {
  blockSize: 4,
  bufferSize: 8,
  maxInputLength: 512,
  wordCount: 1,
  init: () => ({ sum: 0 }),
  absorbStripes(state, bytes, offset, length): void {
    for (let index = offset; index < offset + length; index += 1) {
      state.sum = (state.sum + bytes[index]) >>> 0
    }
  },
  finalize(state, tail, tailLength, totalLength, out): void {
    let sum = state.sum

    for (let index = 0; index < tailLength; index += 1) {
      sum = (sum + tail[index]) >>> 0
    }

    out[0] = (sum ^ totalLength) >>> 0
  },
}

const projection: DigestProjection<number> = {
  wordCount: 1,
  fromWords: (words) => words[0],
  writeWords(output, out): void {
    if (typeof output !== 'number' || !Number.isInteger(output) || output < 0 || output > 0xffff_ffff) {
      throw new HashInvalidInputError('INVALID_DIGEST', 'Digest must be an unsigned 32-bit integer')
    }

    out[0] = output
  },
  encode(output): Uint8Array {
    if (typeof output !== 'number' || !Number.isInteger(output) || output < 0 || output > 0xffff_ffff) {
      throw new HashInvalidInputError('INVALID_DIGEST', 'Digest must be an unsigned 32-bit integer')
    }

    return Uint8Array.of(output, output >>> 8, output >>> 16, output >>> 24)
  },
}

const hash = createScalarHash({
  identity: { kind: 'sum', version: '0.1.0', seed: 0 },
  kernel: sumKernel,
  projection,
})

const strictHash = createScalarHash({
  identity: { kind: 'strict-sum', version: '0.1.0', seed: 0 },
  kernel: { ...sumKernel, maxInputLength: 8 },
  projection,
})

describe('createScalarHash', () => {
  test('gives uint32 the documented little-endian scalar encoding', () => {
    fc.assert(
      fc.property(uint32, (input) => {
        return hash.uint32(input) === hash.bytes(Uint8Array.of(input, input >>> 8, input >>> 16, input >>> 24))
      }),
    )
  })

  test('gives uint64 the documented little-endian scalar encoding', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }), (input) => {
        const bytes = new Uint8Array(8)

        for (let index = 0; index < 8; index += 1) {
          bytes[index] = Number((input >> BigInt(index * 8)) & 0xffn)
        }

        return hash.uint64(input) === hash.bytes(bytes)
      }),
    )
  })

  test('gives strings TextEncoder-compatible UTF-8 encoding', () => {
    fc.assert(
      fc.property(string16bits, (input) => {
        return hash.string(input) === hash.bytes(new TextEncoder().encode(input))
      }),
    )
  })

  test('gives chunked bytes the same digest as one-shot bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 8 }), (input) => {
        const state = strictHash.create()

        for (let offset = 0; offset < input.length; offset += 2) {
          state.update(input.subarray(offset, offset + 2))
        }

        return state.digest() === hash.bytes(input)
      }),
    )
  })

  it('writes words into caller-owned output and finalizes state exactly once', () => {
    const output = new Uint32Array(1)

    hash.bytesInto(Uint8Array.of(1, 2, 3), output)
    expect(output[0]).toBe(hash.bytes(Uint8Array.of(1, 2, 3)))

    const state = strictHash.create()

    state.update(Uint8Array.of(1, 2, 3))
    state.digestInto(output)
    expect(() => state.update(Uint8Array.of(4))).toThrow(HashInvalidInputError)
    expect(() => state.digest()).toThrow(expect.objectContaining({ code: 'STATE_FINALIZED' }))
  })

  it('rejects invalid values and preserves a state when an update is too long', () => {
    expect(() => hash.uint32(-1)).toThrow(expect.objectContaining({ code: 'INVALID_UINT32' }))
    expect(() => hash.uint64(-1n)).toThrow(expect.objectContaining({ code: 'INVALID_UINT64' }))
    expect(() => hash.bytesInto(Uint8Array.of(1), new Uint32Array())).toThrow(
      expect.objectContaining({ code: 'INVALID_OUTPUT' }),
    )
    expect(() => hash.encode(-1)).toThrow(expect.objectContaining({ code: 'INVALID_DIGEST' }))

    const state = strictHash.create()

    expect(() => state.update(new Uint8Array(9))).toThrow(expect.objectContaining({ code: 'INPUT_TOO_LONG' }))
    state.update(Uint8Array.of(1, 2))
    expect(state.digest()).toBe(hash.bytes(Uint8Array.of(1, 2)))
  })
})
