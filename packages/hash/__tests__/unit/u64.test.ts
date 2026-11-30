import fc from 'fast-check'
import {
  add64,
  multiply32x32To64,
  multiply64Low,
  multiply64To128,
  rotateLeft64,
  shiftLeft64,
  shiftRight64,
  subtract64,
  xor64,
} from '../../src/internal/u64'
import { describe, expect, it, test } from 'bun:test'
import {
  addReference,
  multiply64LowReference,
  multiply64To128Reference,
  rotateLeftReference,
  shiftLeftReference,
  shiftRightReference,
  subtractReference,
  uint64ToWords,
  wordsToUint128,
  wordsToUint64,
} from './helpers/model'

const uint64 = fc.bigInt({ min: 0n, max: (1n << 64n) - 1n })
const uint32 = fc.integer({ min: 0, max: 0xffff_ffff })
const distances = fc.integer({ min: 0, max: 63 })

function result64(write: (out: Uint32Array) => void): bigint {
  const out = new Uint32Array(2)

  write(out)
  return wordsToUint64(out[0], out[1])
}

describe('u64 primitives', () => {
  test('adds modulo 2^64', () => {
    fc.assert(
      fc.property(uint64, uint64, (left, right) => {
        const [leftLow, leftHigh] = uint64ToWords(left)
        const [rightLow, rightHigh] = uint64ToWords(right)

        return result64((out) => add64(out, leftLow, leftHigh, rightLow, rightHigh)) === addReference(left, right)
      }),
      { numRuns: 10_000 },
    )
  })

  test('subtracts modulo 2^64', () => {
    fc.assert(
      fc.property(uint64, uint64, (left, right) => {
        const [leftLow, leftHigh] = uint64ToWords(left)
        const [rightLow, rightHigh] = uint64ToWords(right)

        return (
          result64((out) => subtract64(out, leftLow, leftHigh, rightLow, rightHigh)) === subtractReference(left, right)
        )
      }),
      { numRuns: 10_000 },
    )
  })

  test('xors words', () => {
    fc.assert(
      fc.property(uint64, uint64, (left, right) => {
        const [leftLow, leftHigh] = uint64ToWords(left)
        const [rightLow, rightHigh] = uint64ToWords(right)

        return result64((out) => xor64(out, leftLow, leftHigh, rightLow, rightHigh)) === (left ^ right)
      }),
      { numRuns: 10_000 },
    )
  })

  test('shifts and rotates exactly', () => {
    fc.assert(
      fc.property(uint64, distances, (value, distance) => {
        const [low, high] = uint64ToWords(value)

        return (
          result64((out) => shiftLeft64(out, low, high, distance)) === shiftLeftReference(value, BigInt(distance)) &&
          result64((out) => shiftRight64(out, low, high, distance)) === shiftRightReference(value, BigInt(distance)) &&
          result64((out) => rotateLeft64(out, low, high, distance)) === rotateLeftReference(value, BigInt(distance))
        )
      }),
      { numRuns: 10_000 },
    )
  })

  test('multiplies unsigned 32-bit words exactly', () => {
    fc.assert(
      fc.property(uint32, uint32, (left, right) => {
        const actual = result64((out) => multiply32x32To64(out, left, right))

        return actual === BigInt(left) * BigInt(right)
      }),
      { numRuns: 10_000 },
    )
  })

  test('multiplies 64-bit words modulo 2^64', () => {
    fc.assert(
      fc.property(uint64, uint64, (left, right) => {
        const [leftLow, leftHigh] = uint64ToWords(left)
        const [rightLow, rightHigh] = uint64ToWords(right)

        return (
          result64((out) => multiply64Low(out, leftLow, leftHigh, rightLow, rightHigh)) ===
          multiply64LowReference(left, right)
        )
      }),
      { numRuns: 10_000 },
    )
  })

  test('multiplies 64-bit words into exact 128-bit output', () => {
    fc.assert(
      fc.property(uint64, uint64, (left, right) => {
        const [leftLow, leftHigh] = uint64ToWords(left)
        const [rightLow, rightHigh] = uint64ToWords(right)
        const out = new Uint32Array(4)

        multiply64To128(out, leftLow, leftHigh, rightLow, rightHigh)

        return wordsToUint128(out) === multiply64To128Reference(left, right)
      }),
      { numRuns: 10_000 },
    )
  })

  it('propagates low-word carries and handles the full-width product', () => {
    expect(result64((out) => add64(out, 0xffff_ffff, 0, 1, 0))).toBe(0x1_0000_0000n)

    const out = new Uint32Array(4)

    multiply64To128(out, 0xffff_ffff, 0xffff_ffff, 0xffff_ffff, 0xffff_ffff)
    expect(wordsToUint128(out)).toBe((1n << 128n) - (1n << 65n) + 1n)
  })
})
