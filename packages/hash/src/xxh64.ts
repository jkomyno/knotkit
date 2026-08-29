import { HashInvalidInputError } from './errors'
import { createScalarHash } from './internal/scalar-hash'
import type { DigestProjection, ScalarHash, ScalarKernel } from './internal/scalar-hash'
import { assertSeed64 } from './internal/scalar'
import { add64, multiply64Low, rotateLeft64, shiftRight64, subtract64, xor64 } from './internal/u64'
import { HASH_PACKAGE_VERSION } from './version'

const PRIME1_LOW = 0x85eb_ca87
const PRIME1_HIGH = 0x9e37_79b1
const PRIME2_LOW = 0x27d4_eb4f
const PRIME2_HIGH = 0xc2b2_ae3d
const PRIME3_LOW = 0x9e37_79f9
const PRIME3_HIGH = 0x1656_67b1
const PRIME4_LOW = 0xc2b2_ae63
const PRIME4_HIGH = 0x85eb_ca77
const PRIME5_LOW = 0x1656_67c5
const PRIME5_HIGH = 0x27d4_eb2f

type Xxh64State = Uint32Array

const projection: DigestProjection<bigint> = {
  wordCount: 2,
  fromWords: (words) => (BigInt(words[1]) << 32n) | BigInt(words[0]),
  writeWords(output, out): void {
    if (typeof output !== 'bigint' || output < 0n || output > (1n << 64n) - 1n) {
      throw new HashInvalidInputError('INVALID_DIGEST', 'XXH64 digests must be unsigned 64-bit bigints')
    }
    out[0] = Number(output & 0xffff_ffffn)
    out[1] = Number((output >> 32n) & 0xffff_ffffn)
  },
  toBytes(output): Uint8Array {
    if (typeof output !== 'bigint' || output < 0n || output > (1n << 64n) - 1n) {
      throw new HashInvalidInputError('INVALID_DIGEST', 'XXH64 digests must be unsigned 64-bit bigints')
    }
    return Uint8Array.of(
      Number((output >> 56n) & 0xffn),
      Number((output >> 48n) & 0xffn),
      Number((output >> 40n) & 0xffn),
      Number((output >> 32n) & 0xffn),
      Number((output >> 24n) & 0xffn),
      Number((output >> 16n) & 0xffn),
      Number((output >> 8n) & 0xffn),
      Number(output & 0xffn),
    )
  },
}

/**
 * Create an XXH64 factory with an unsigned 64-bit seed.
 *
 * XXH64 is non-cryptographic and is unsuitable for passwords, signatures,
 * MACs, secret-derived identifiers, or hostile-input collision resistance.
 */
export function xxh64(seed: bigint = 0n): ScalarHash<'xxh64', bigint, bigint> {
  assertSeed64(seed)

  const seedLow = Number(seed & 0xffff_ffffn)
  const seedHigh = Number((seed >> 32n) & 0xffff_ffffn)

  return createScalarHash({
    identity: { kind: 'xxh64', version: HASH_PACKAGE_VERSION, seed },
    kernel: createKernel(seedLow, seedHigh),
    projection,
  })
}

function createKernel(seedLow: number, seedHigh: number): ScalarKernel<Xxh64State> {
  return {
    blockSize: 32,
    bufferSize: 32,
    maxInputLength: Number.MAX_SAFE_INTEGER,
    wordCount: 2,
    init: () => initialize(seedLow, seedHigh),
    absorbStripes(state, bytes, offset, length): void {
      for (let stripeOffset = offset; stripeOffset < offset + length; stripeOffset += 32) {
        round(state, 0, read32(bytes, stripeOffset), read32(bytes, stripeOffset + 4))
        round(state, 2, read32(bytes, stripeOffset + 8), read32(bytes, stripeOffset + 12))
        round(state, 4, read32(bytes, stripeOffset + 16), read32(bytes, stripeOffset + 20))
        round(state, 6, read32(bytes, stripeOffset + 24), read32(bytes, stripeOffset + 28))
      }
    },
    finalize(state, tail, tailLength, totalLength, out): void {
      let low: number
      let high: number

      if (totalLength >= 32) {
        rotateLeft64(state.subarray(8, 10), state[0], state[1], 1)
        low = state[8]
        high = state[9]
        addRotated(state, low, high, 2, 7)
        low = state[8]
        high = state[9]
        addRotated(state, low, high, 4, 12)
        low = state[8]
        high = state[9]
        addRotated(state, low, high, 6, 18)
        low = state[8]
        high = state[9]

        mergeRound(state, low, high, state[0], state[1])
        low = state[8]
        high = state[9]
        mergeRound(state, low, high, state[2], state[3])
        low = state[8]
        high = state[9]
        mergeRound(state, low, high, state[4], state[5])
        low = state[8]
        high = state[9]
        mergeRound(state, low, high, state[6], state[7])
        low = state[8]
        high = state[9]
      } else {
        add64(state.subarray(8, 10), seedLow, seedHigh, PRIME5_LOW, PRIME5_HIGH)
        low = state[8]
        high = state[9]
      }

      const lengthLow = totalLength >>> 0
      const lengthHigh = Math.floor(totalLength / 0x1_0000_0000)
      add64(state.subarray(8, 10), low, high, lengthLow, lengthHigh)
      low = state[8]
      high = state[9]

      let offset = 0
      while (offset + 8 <= tailLength) {
        round(state, 10, read32(tail, offset), read32(tail, offset + 4))
        xor64(state.subarray(8, 10), low, high, state[10], state[11])
        rotateLeft64(state.subarray(8, 10), state[8], state[9], 27)
        multiply64Low(state.subarray(8, 10), state[8], state[9], PRIME1_LOW, PRIME1_HIGH)
        add64(state.subarray(8, 10), state[8], state[9], PRIME4_LOW, PRIME4_HIGH)
        low = state[8]
        high = state[9]
        offset += 8
      }

      if (offset + 4 <= tailLength) {
        multiply64Low(state.subarray(10, 12), read32(tail, offset), 0, PRIME1_LOW, PRIME1_HIGH)
        xor64(state.subarray(8, 10), low, high, state[10], state[11])
        rotateLeft64(state.subarray(8, 10), state[8], state[9], 23)
        multiply64Low(state.subarray(8, 10), state[8], state[9], PRIME2_LOW, PRIME2_HIGH)
        add64(state.subarray(8, 10), state[8], state[9], PRIME3_LOW, PRIME3_HIGH)
        low = state[8]
        high = state[9]
        offset += 4
      }

      while (offset < tailLength) {
        multiply64Low(state.subarray(10, 12), tail[offset], 0, PRIME5_LOW, PRIME5_HIGH)
        xor64(state.subarray(8, 10), low, high, state[10], state[11])
        rotateLeft64(state.subarray(8, 10), state[8], state[9], 11)
        multiply64Low(state.subarray(8, 10), state[8], state[9], PRIME1_LOW, PRIME1_HIGH)
        low = state[8]
        high = state[9]
        offset += 1
      }

      shiftRight64(state.subarray(10, 12), low, high, 33)
      xor64(state.subarray(8, 10), low, high, state[10], state[11])
      multiply64Low(state.subarray(8, 10), state[8], state[9], PRIME2_LOW, PRIME2_HIGH)
      shiftRight64(state.subarray(10, 12), state[8], state[9], 29)
      xor64(state.subarray(8, 10), state[8], state[9], state[10], state[11])
      multiply64Low(state.subarray(8, 10), state[8], state[9], PRIME3_LOW, PRIME3_HIGH)
      shiftRight64(state.subarray(10, 12), state[8], state[9], 32)
      xor64(out, state[8], state[9], state[10], state[11])
    },
  }
}

function initialize(seedLow: number, seedHigh: number): Xxh64State {
  const state = new Uint32Array(12)

  add64(state.subarray(0, 2), seedLow, seedHigh, PRIME1_LOW, PRIME1_HIGH)
  add64(state.subarray(0, 2), state[0], state[1], PRIME2_LOW, PRIME2_HIGH)
  add64(state.subarray(2, 4), seedLow, seedHigh, PRIME2_LOW, PRIME2_HIGH)
  state[4] = seedLow
  state[5] = seedHigh
  subtract64(state.subarray(6, 8), seedLow, seedHigh, PRIME1_LOW, PRIME1_HIGH)

  return state
}

function round(state: Xxh64State, target: number, inputLow: number, inputHigh: number): void {
  multiply64Low(state.subarray(8, 10), inputLow, inputHigh, PRIME2_LOW, PRIME2_HIGH)
  add64(state.subarray(target, target + 2), state[target], state[target + 1], state[8], state[9])
  rotateLeft64(state.subarray(8, 10), state[target], state[target + 1], 31)
  multiply64Low(state.subarray(target, target + 2), state[8], state[9], PRIME1_LOW, PRIME1_HIGH)
}

function mergeRound(state: Xxh64State, low: number, high: number, valueLow: number, valueHigh: number): void {
  round(state, 10, valueLow, valueHigh)
  xor64(state.subarray(8, 10), low, high, state[10], state[11])
  multiply64Low(state.subarray(8, 10), state[8], state[9], PRIME1_LOW, PRIME1_HIGH)
  add64(state.subarray(8, 10), state[8], state[9], PRIME4_LOW, PRIME4_HIGH)
}

function addRotated(state: Xxh64State, low: number, high: number, index: number, distance: number): void {
  rotateLeft64(state.subarray(10, 12), state[index], state[index + 1], distance)
  add64(state.subarray(8, 10), low, high, state[10], state[11])
}

function read32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
}
