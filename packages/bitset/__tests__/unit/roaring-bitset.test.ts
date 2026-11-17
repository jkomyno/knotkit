import { describe, expect, it } from 'vitest'
import { BITSET_MAX_ID, roaringBitset } from 'src'

describe('roaringBitset', () => {
  it('stores ids on both sides of a chunk boundary', () => {
    const bitset = roaringBitset({ items: [0, 65_535, 65_536, 65_537, 131_072] })

    expect([...bitset]).toStrictEqual([0, 65_535, 65_536, 65_537, 131_072])
    expect(bitset.size).toBe(5)
    expect(bitset.rank(65_535)).toBe(2)
    expect(bitset.rank(65_536)).toBe(3)
    expect(bitset.ceiling(65_536)).toBe(65_536)
    expect(bitset.ceiling(65_538)).toBe(131_072)
  })

  it('promotes a chunk to a bitmap above the array crossover', () => {
    const bitset = roaringBitset()

    expect(bitset.addRange(0, 4096)).toBe(4096)
    expect(bitset.at(4095)).toBe(4095)
    expect(bitset.at(-1)).toBe(4095)
    expect(bitset.addRange(0, 4097)).toBe(1)
    expect(bitset.at(4096)).toBe(4096)
    expect(bitset.deleteRange(0, 4096)).toBe(4096)
    expect(bitset.size).toBe(1)
    expect([...bitset]).toStrictEqual([4096])
  })

  it('drops a chunk once its last id leaves', () => {
    const bitset = roaringBitset({ items: [65_536] })

    expect([...bitset]).toStrictEqual([65_536])
    expect(bitset.delete(65_536)).toBe(true)
    expect([...bitset]).toStrictEqual([])
    expect(bitset.size).toBe(0)
    expect(bitset.ceiling(0)).toBeUndefined()
  })

  it('reads order statistics inside one bitmap container', () => {
    const bitset = roaringBitset()

    bitset.addRange(5000, 25_000)

    expect(bitset.size).toBe(20_000)
    expect(bitset.at(0)).toBe(5000)
    expect(bitset.at(19_999)).toBe(24_999)
    expect(bitset.rank(4999)).toBe(0)
    expect(bitset.rank(5000)).toBe(1)
    expect(bitset.rank(12_345)).toBe(7346)
    expect(bitset.ceiling(12_345)).toBe(12_345)
    expect(bitset.ceiling(24_999)).toBe(24_999)
  })

  it('spans several chunks in one range write', () => {
    const bitset = roaringBitset()

    expect(bitset.addRange(65_530, 131_075)).toBe(65_545)
    expect(bitset.size).toBe(65_545)
    expect(bitset.at(0)).toBe(65_530)
    expect(bitset.at(-1)).toBe(131_074)
    expect(bitset.rank(65_536)).toBe(7)
    expect(bitset.deleteRange(65_530, 131_075)).toBe(65_545)
    expect(bitset.size).toBe(0)
  })

  it('keeps a single far id without allocating the span', () => {
    const bitset = roaringBitset({ items: [BITSET_MAX_ID] })

    expect(bitset.size).toBe(1)
    expect(bitset.at(0)).toBe(BITSET_MAX_ID)
    expect(bitset.rank(BITSET_MAX_ID)).toBe(1)
    expect(bitset.ceiling(BITSET_MAX_ID)).toBe(BITSET_MAX_ID)
  })

  it('counts intersections per container', () => {
    const left = roaringBitset()
    const right = roaringBitset()

    left.addRange(0, 10_000)
    right.addRange(5000, 15_000)

    expect(left.intersectionSize(right)).toBe(5000)
    expect(left.isSubsetOf(right)).toBe(false)
    expect(left.isDisjointFrom(right)).toBe(false)
    expect(left.deleteRange(0, 5000)).toBe(5000)
    expect(left.isSubsetOf(right)).toBe(true)
  })
})
