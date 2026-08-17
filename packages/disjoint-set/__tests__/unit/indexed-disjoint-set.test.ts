import { type DisjointSet, DisjointSetInvalidInputError, indexedDisjointSet } from 'src'
import { captureError } from './helpers/harness'

const ABSENT = 'Element is not part of the disjoint set'
const DUPLICATE = 'Element is already part of the disjoint set'

describe('indexedDisjointSet', () => {
  it('creates the dense range as singleton sets', () => {
    const set = indexedDisjointSet(4)

    expectTypeOf(set).toEqualTypeOf<DisjointSet<number>>()
    expect(set.kind).toBe('indexed')
    expect(set.size).toBe(4)
    expect(set.setCount).toBe(4)
    expect([...set.elements()]).toEqual([0, 1, 2, 3])
    expect(set.getSets()).toEqual(
      new Map([
        [0, [0]],
        [1, [1]],
        [2, [2]],
        [3, [3]],
      ]),
    )
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 0x80000000])('rejects invalid size %s', (size) => {
    expect(() => indexedDisjointSet(size)).toThrow(DisjointSetInvalidInputError)
  })

  it('throws a DisjointSetInvalidInputError carrying a machine-readable code', () => {
    const error = captureError(() => indexedDisjointSet(-1))

    expect(error).toBeInstanceOf(DisjointSetInvalidInputError)
    expect((error as DisjointSetInvalidInputError)._tag).toBe('InvalidInputError')
    expect((error as DisjointSetInvalidInputError).code).toBe('SIZE_OUT_OF_RANGE')
  })

  it('supports an empty range', () => {
    const set = indexedDisjointSet(0)

    expect(set.size).toBe(0)
    expect(set.setCount).toBe(0)
    expect([...set.elements()]).toEqual([])
    expect(set.getSets()).toEqual(new Map())
  })

  it('merges by representative and decrements setCount once', () => {
    const set = indexedDisjointSet(5)

    expect(set.unite(0, 1)).toBe(true)
    expect(set.unite(1, 2)).toBe(true)
    expect(set.unite(2, 0)).toBe(false)

    expect(set.setCount).toBe(3)
    expect(set.areConnected(0, 2)).toBe(true)
    expect(set.areConnected(0, 3)).toBe(false)
    expect(set.find(2)).toBe(set.find(0))
  })

  it('groups every index under its representative', () => {
    const set = indexedDisjointSet(6)
    set.unite(0, 2)
    set.unite(2, 4)
    set.unite(1, 3)

    expect([...set.getSets().values()]).toEqual([[0, 2, 4], [1, 3], [5]])
  })

  it('appends the next dense index and grows beyond the initial capacity', () => {
    const set = indexedDisjointSet(0)

    for (let index = 0; index < 40; index += 1) {
      set.add(index)
    }

    expect(set.size).toBe(40)
    expect(set.setCount).toBe(40)
    expect([...set.elements()]).toEqual(Array.from({ length: 40 }, (_, index) => index))
  })

  it('rejects duplicate and non-dense additions', () => {
    const set = indexedDisjointSet(3)

    expect(() => set.add(2)).toThrow(DUPLICATE)
    expect(() => set.add(4)).toThrow('can only append index 3')
    expect(() => set.add(-1)).toThrow('can only append index 3')
    expect(set.size).toBe(3)
  })

  it.each([-1, 3, 1.5, Number.NaN])('rejects absent index %s', (index) => {
    const set = indexedDisjointSet(3)

    expect(set.has(index)).toBe(false)
    expect(() => set.find(index)).toThrow(ABSENT)
    expect(() => set.unite(0, index)).toThrow(ABSENT)
    expect(() => set.areConnected(index, 0)).toThrow(ABSENT)
  })

  it('freezes the element iteration bound when elements are requested', () => {
    const set = indexedDisjointSet(2)
    const elements = set.elements()

    set.add(2)

    expect([...elements]).toEqual([0, 1])
    expect([...set.elements()]).toEqual([0, 1, 2])
  })
})
