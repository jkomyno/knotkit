import fc from 'fast-check'
import { PrngInvalidInputError, uniformInt64, xoroshiro128StarStar } from '../../src'
import type { Xoroshiro128StarStarState } from '../../src'
import { describe, expect, it, test } from 'bun:test'

const UINT64_RANGE = 1n << 64n

const stateWord = fc.bigInt({ min: 0n, max: UINT64_RANGE - 1n })
const validState = fc.tuple(stateWord, stateWord).filter(([state0, state1]) => state0 !== 0n || state1 !== 0n)
const boundArb = fc.bigInt({ min: 1n, max: UINT64_RANGE })

function sequencesMatch(state: Xoroshiro128StarStarState, upperExclusive: bigint, count: number): boolean {
  const left = xoroshiro128StarStar(state)
  const right = xoroshiro128StarStar(state)

  for (let index = 0; index < count; index += 1) {
    if (uniformInt64(left.next, upperExclusive) !== uniformInt64(right.next, upperExclusive)) {
      return false
    }
  }

  return true
}

describe('uniformInt64', () => {
  test('returns integers inside the requested range', () => {
    fc.assert(
      fc.property(validState, boundArb, (state, upperExclusive) => {
        const random = xoroshiro128StarStar(state)

        return Array.from({ length: 64 }, () => uniformInt64(random.next, upperExclusive)).every(
          (value) => value >= 0n && value < upperExclusive,
        )
      }),
    )
  })

  test('replays the same sequence for a seeded source', () => {
    fc.assert(fc.property(validState, boundArb, (state, upperExclusive) => sequencesMatch(state, upperExclusive, 32)))
  })

  it('accepts a xoroshiro128** generator as its source', () => {
    const random = xoroshiro128StarStar([1n, 2n])

    expect(Array.from({ length: 4 }, () => uniformInt64(random.next, 6n))).toEqual([0n, 0n, 4n, 2n])
  })

  it('rejects the incomplete high end before taking the remainder', () => {
    const values = [UINT64_RANGE - 1n, 2n]

    let calls = 0
    const random = (): bigint => {
      const value = values[calls]

      calls += 1
      return value
    }

    expect(uniformInt64(random, 3n)).toBe(2n)
    expect(calls).toBe(2)
  })

  it.each([
    [0n, 1n, 0n],
    [UINT64_RANGE - 1n, UINT64_RANGE, UINT64_RANGE - 1n],
  ])('maps boundary draw %s with upper bound %s to %s', (draw, upperExclusive, expected) => {
    expect(uniformInt64(() => draw, upperExclusive)).toBe(expected)
  })

  it.each([0n, -1n, UINT64_RANGE + 1n])('rejects invalid upper bound %s', (upperExclusive) => {
    expect(() => uniformInt64(() => 0n, upperExclusive)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/prng', _tag: 'InvalidInputError', code: 'INVALID_BOUND' }),
    )
  })

  it.each([1.5, Number.NaN, '1', null, undefined])('rejects non-bigint upper bound %s', (upperExclusive) => {
    expect(() => uniformInt64(() => 0n, upperExclusive as unknown as bigint)).toThrowError(
      expect.objectContaining({ code: 'INVALID_BOUND' }),
    )
  })

  it.each([-1n, UINT64_RANGE, UINT64_RANGE + 1n])('rejects invalid source value %s', (value) => {
    expect(() => uniformInt64(() => value, 2n)).toThrowError(
      expect.objectContaining({
        moduleName: 'knotkit/prng',
        _tag: 'InvalidInputError',
        code: 'INVALID_SOURCE_VALUE',
      }),
    )
  })

  it.each([0, 0.5, '0', null, undefined])('rejects non-bigint source value %s', (value) => {
    expect(() => uniformInt64(() => value as unknown as bigint, 2n)).toThrowError(
      expect.objectContaining({ code: 'INVALID_SOURCE_VALUE' }),
    )
  })

  it('validates every consumed source value', () => {
    const values = [UINT64_RANGE - 1n, UINT64_RANGE]

    let calls = 0

    expect(() => uniformInt64(() => values[calls++] ?? 0n, 3n)).toThrowError(
      expect.objectContaining({ code: 'INVALID_SOURCE_VALUE' }),
    )
  })

  it('uses its package-specific invalid-input error', () => {
    expect(() => uniformInt64(() => 0n, 0n)).toThrow(PrngInvalidInputError)
  })
})
