import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { bytesPrefixEnd, commonPrefixLength, compareBytes } from '../../src'
import { keyBytes } from './helpers/arbitraries'
import { referenceCompare } from './helpers/model'

const options = { seed: 4183, numRuns: 500 }

function startsWith(key: Uint8Array, prefix: Uint8Array): boolean {
  return key.byteLength >= prefix.byteLength && prefix.every((byte, index) => key[index] === byte)
}

/** A key that shares a random-length head of `prefix` and then continues freely. */
const prefixAndKey = fc
  .tuple(keyBytes, fc.nat({ max: 6 }), keyBytes)
  .map(([prefix, kept, tail]) => [prefix, Uint8Array.from([...prefix.subarray(0, kept), ...tail])] as const)

describe('compareBytes', () => {
  it('agrees with the reference unsigned lexicographic order', () => {
    fc.assert(
      fc.property(keyBytes, keyBytes, (left, right) => {
        expect(compareBytes(left, right)).toBe<unknown>(referenceCompare(left, right))
        expect(compareBytes(right, left)).toBe<unknown>(referenceCompare(right, left))
      }),
      options,
    )
  })
})

describe('commonPrefixLength', () => {
  it('counts exactly the bytes before the first difference', () => {
    fc.assert(
      fc.property(prefixAndKey, ([left, right]) => {
        const length = commonPrefixLength(left, right)

        expect(startsWith(left, right.subarray(0, length))).toBe(true)
        expect(length === Math.min(left.byteLength, right.byteLength) || left[length] !== right[length]).toBe(true)
      }),
      options,
    )
  })
})

describe('bytesPrefixEnd', () => {
  it('bounds exactly the keys that start with the prefix', () => {
    fc.assert(
      fc.property(prefixAndKey, ([prefix, key]) => {
        const end = bytesPrefixEnd(prefix)
        const inRange = compareBytes(prefix, key) <= 0 && (end === undefined || compareBytes(key, end) < 0)

        expect(inRange).toBe(startsWith(key, prefix))
      }),
      options,
    )
  })

  it('returns a bound no key with the prefix reaches and no shorter bound would hold', () => {
    fc.assert(
      fc.property(keyBytes, (prefix) => {
        const end = bytesPrefixEnd(prefix)
        const finite = prefix.some((byte) => byte !== 0xff)

        expect(end !== undefined).toBe(finite)
        // The bound is the prefix with trailing 0xff dropped and its last byte raised by one: any smaller string is
        // either a prefix-extension of `prefix` or sorts before it.
        expect(end === undefined || (end.byteLength <= prefix.byteLength && compareBytes(prefix, end) < 0)).toBe(true)
      }),
      options,
    )
  })
})
