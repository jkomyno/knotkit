import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BITSET_MAX_ID, denseBitset, roaringBitset } from 'src'
import { bitsetState } from '../../src/internal/state'

/** The container forms a roaring bitset holds, read through the package's own state bridge. */
function containerForms(bitset: ReturnType<typeof roaringBitset>): string[] {
  const source = bitsetState.stateOf(bitset)?.kernel.source()
  if (source === undefined) return []
  return Array.from({ length: source.chunkCount }, (_, index) => source.viewAt(index).form)
}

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

  it('keeps sparse chunks as arrays when copying a dense bitset', () => {
    const sparse = denseBitset({ items: Array.from({ length: 200 }, (_, index) => index * 65_536 + 7) })
    const copy = roaringBitset({ items: sparse })
    const merged = roaringBitset({ items: [8, 65_543] })
    merged.addAll(sparse)

    expect(copy.size).toBe(200)
    expect(new Set(containerForms(copy))).toStrictEqual(new Set(['array']))
    expect(new Set(containerForms(merged))).toStrictEqual(new Set(['array']))
    expect(merged.size).toBe(201)
  })

  it('promotes only when a union can pass the crossover', () => {
    const bitset = roaringBitset({ items: Array.from({ length: 3000 }, (_, index) => index * 2) })
    bitset.addAll(denseBitset({ items: Array.from({ length: 3000 }, (_, index) => index * 2 + 1) }))

    expect(bitset.size).toBe(6000)
    expect(containerForms(bitset)).toStrictEqual(['bitmap'])
  })

  it('looks ids up through its key table once it is dense enough to build one', () => {
    const bitset = roaringBitset()
    bitset.addRange(0, 20 * 65_536)
    // A key past the table's end widens it; a deleted middle chunk shifts every later key.
    bitset.add(BITSET_MAX_ID)
    bitset.deleteRange(5 * 65_536, 6 * 65_536)
    bitset.add(5 * 65_536 + 3)

    expect(bitset.has(BITSET_MAX_ID)).toBe(true)
    expect(bitset.has(5 * 65_536)).toBe(false)
    expect(bitset.has(5 * 65_536 + 3)).toBe(true)
    expect(bitset.has(19 * 65_536 + 9)).toBe(true)
    expect(bitset.has(20 * 65_536)).toBe(false)
    expect(bitset.delete(BITSET_MAX_ID)).toBe(true)
    expect(bitset.has(BITSET_MAX_ID)).toBe(false)
    expect(bitset.size).toBe(19 * 65_536 + 1)
    expect(bitset.countRange(5 * 65_536, 6 * 65_536)).toBe(1)
  })

  it('agrees with a Set model while its key table is built, widened, and dropped', () => {
    const idArb = fc.oneof(fc.integer({ min: 0, max: 41 * 65_536 }), fc.integer({ min: 0, max: BITSET_MAX_ID }))
    const operationArb = fc.tuple(fc.boolean(), idArb)

    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 41 * 65_536 }), { minLength: 40, maxLength: 200 }),
        fc.array(operationArb, { maxLength: 200 }),
        (seed, operations) => {
          const bitset = roaringBitset({ items: seed })
          const model = new Set(seed)

          for (const [add, id] of operations) {
            expect(add ? bitset.add(id) : bitset.delete(id)).toBe(add ? !model.has(id) : model.has(id))
            if (add) model.add(id)
            else model.delete(id)
          }

          for (const id of model) expect(bitset.has(id)).toBe(true)
          for (const [, id] of operations) expect(bitset.has(id)).toBe(model.has(id))
          expect(bitset.size).toBe(model.size)
        },
      ),
      { numRuns: 30 },
    )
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
