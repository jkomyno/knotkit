import { describe, expect, it } from 'bun:test'
import { denseBitset, roaringBitset } from '../../src'
import { deserializeBitset, serializeBitset } from '../../src/wire'

describe('denseBitset', () => {
  it('masks the head and tail of a range that starts mid-word', () => {
    const bitset = denseBitset()

    expect(bitset.addRange(3, 70)).toBe(67)
    expect(bitset.size).toBe(67)
    expect(bitset.at(0)).toBe(3)
    expect(bitset.at(-1)).toBe(69)
    expect(bitset.rank(2)).toBe(0)
    expect(bitset.rank(3)).toBe(1)
    expect(bitset.ceiling(3)).toBe(3)
    expect(bitset.ceiling(70)).toBeUndefined()
  })

  it('trims trailing words so a later range write starts from the real span', () => {
    const bitset = denseBitset({ items: [100_000] })

    expect(bitset.size).toBe(1)
    expect(bitset.deleteRange(0, 100_001)).toBe(1)
    expect(bitset.size).toBe(0)
    expect([...bitset]).toStrictEqual([])

    expect(bitset.addRange(0, 3)).toBe(3)
    expect([...bitset]).toStrictEqual([0, 1, 2])
  })

  it('keeps its contents when the largest id comes and goes', () => {
    const bitset = denseBitset({ items: [1, 5] })

    for (let cycle = 0; cycle < 50; cycle += 1) {
      expect(bitset.add(2 ** 22)).toBe(true)
      expect(bitset.at(-1)).toBe(2 ** 22)
      expect(bitset.delete(2 ** 22)).toBe(true)
    }

    expect([...bitset]).toStrictEqual([1, 5])
    expect(bitset.floor(2 ** 22)).toBe(5)
    expect(bitset.ceiling(6)).toBeUndefined()
    expect(bitset.addRange(10, 12)).toBe(2)
    expect([...bitset]).toStrictEqual([1, 5, 10, 11])

    bitset.add(2 ** 22)
    bitset.delete(2 ** 22)
    expect(bitset.rank(2 ** 22)).toBe(4)
    expect(bitset.countRange(0, 2 ** 23)).toBe(4)
    expect(bitset.equals(roaringBitset({ items: [1, 5, 10, 11] }))).toBe(true)
    expect([...deserializeBitset(serializeBitset(bitset))]).toStrictEqual([1, 5, 10, 11])
  })
})
