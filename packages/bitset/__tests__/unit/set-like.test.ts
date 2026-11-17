import { describe, expect, it } from 'vitest'
import { denseBitset, roaringBitset } from 'src'

describe('set-like conformance', () => {
  it('builds a native Set from the ascending ids', () => {
    const bitset = roaringBitset({ items: [5, 1, 5] })

    expect([...new Set(bitset)]).toStrictEqual([1, 5])
  })

  it('is accepted by the native set methods as their operand', () => {
    const bitset = roaringBitset({ items: [2, 5] })
    const native = new Set([2, 5])
    const other = new Set([2, 9])

    expect(native.isSubsetOf(bitset)).toBe(true)
    expect(native.isDisjointFrom(bitset)).toBe(false)
    expect(new Set([7]).isDisjointFrom(bitset)).toBe(true)
    expect(other.isSubsetOf(bitset)).toBe(false)
    expect(new Set([2, 5, 9]).isSupersetOf(bitset)).toBe(true)
  })

  it('composes with the native set methods into a native Set', () => {
    const bitset = denseBitset({ items: [2, 5] })

    expect([...new Set([7]).union(bitset)]).toStrictEqual([7, 2, 5])
    expect([...new Set([2, 5, 7]).intersection(bitset)]).toStrictEqual([2, 5])
    expect([...new Set([2, 7]).difference(bitset)]).toStrictEqual([7])
    expect([...new Set([2, 7]).symmetricDifference(bitset)]).toStrictEqual([7, 5])
  })

  it('answers has for values that are not ids instead of throwing', () => {
    const bitset = roaringBitset({ items: [2] })

    for (const value of [-1, 1.5, Number.NaN, '2', 2 ** 32]) {
      expect(bitset.has(value as never)).toBe(false)
    }
  })
})
