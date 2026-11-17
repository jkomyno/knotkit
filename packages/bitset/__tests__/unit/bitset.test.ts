import { describe, expect, it } from 'vitest'
import { BITSET_MAX_BOUND, BITSET_MAX_ID, denseBitset, roaringBitset, type BitsetInvalidInputErrorCode } from 'src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe.each(factories)('%s Bitset', (kind, create) => {
  it('reports its kind and collapses duplicate items', () => {
    const bitset = create({ items: [5, 1, 5] })

    expect(bitset.kind).toBe(kind)
    expect(bitset.size).toBe(2)
    expect([...bitset]).toStrictEqual([1, 5])
  })

  it('answers membership without validating', () => {
    const bitset = create({ items: [2, 5] })

    expect(bitset.has(2)).toBe(true)
    expect(bitset.has(3)).toBe(false)
    expect(bitset.has(-1)).toBe(false)
    expect(bitset.has(1.5)).toBe(false)
    expect(bitset.has(Number.NaN)).toBe(false)
    expect(bitset.has(BITSET_MAX_BOUND)).toBe(false)
    expect(bitset.has('2' as never)).toBe(false)
  })

  it('reports whether a single write changed membership', () => {
    const bitset = create()

    expect(bitset.add(7)).toBe(true)
    expect(bitset.add(7)).toBe(false)
    expect(bitset.delete(7)).toBe(true)
    expect(bitset.delete(7)).toBe(false)
    expect(bitset.size).toBe(0)
  })

  it('applies a half-open range and counts the changes', () => {
    const bitset = create()

    expect(bitset.addRange(0, 4)).toBe(4)
    expect([...bitset]).toStrictEqual([0, 1, 2, 3])
    expect(bitset.addRange(2, 6)).toBe(2)
    expect(bitset.deleteRange(2, 4)).toBe(2)
    expect([...bitset]).toStrictEqual([0, 1, 4, 5])
    expect(bitset.addRange(4, 4)).toBe(0)
    expect(bitset.deleteRange(9, 9)).toBe(0)
  })

  it('accepts the top of the domain as a bound and rejects a broken range', () => {
    const bitset = create({ items: [BITSET_MAX_ID] })

    expect(bitset.addRange(BITSET_MAX_ID, BITSET_MAX_BOUND)).toBe(0)
    expect(bitset.has(BITSET_MAX_ID)).toBe(true)
    expect(captureError(() => bitset.addRange(3, 1))).toStrictEqual(invalidInput('INVALID_RANGE'))
  })

  it('stages an operand before applying it, so a bad id changes nothing', () => {
    const bitset = create({ items: [1, 2, 3] })

    expect(captureError(() => bitset.addAll([4, -1]))).toStrictEqual(invalidInput('INVALID_ID'))
    expect([...bitset]).toStrictEqual([1, 2, 3])
  })

  it('treats an operand that is itself as a no-op', () => {
    const bitset = create({ items: [1, 2, 3] })

    expect(bitset.addAll(bitset)).toBe(0)
    expect(bitset.retainAll(bitset)).toBe(0)
    expect(bitset.deleteAll(bitset)).toBe(3)
    expect(bitset.size).toBe(0)
  })

  it('keeps only the ids a generic operand names', () => {
    const bitset = create({ items: [1, 2, 3, 4] })

    expect(bitset.retainAll([2, 4, 9])).toBe(2)
    expect([...bitset]).toStrictEqual([2, 4])
  })

  it('copies another layout container by container', () => {
    const source = roaringBitset({ items: [1, 2, 3] })
    const copy = create({ items: source })

    expect(copy.kind).toBe(kind)
    expect([...copy]).toStrictEqual([1, 2, 3])
    expect(copy.equals(source)).toBe(true)
    expect(copy).not.toBe(source)
  })

  it('refuses an operand this package did not produce', () => {
    const bitset = create({ items: [1] })

    expect(captureError(() => bitset.equals({ size: 1 } as never))).toStrictEqual(invalidInput('FOREIGN_BITSET'))
  })

  it('invalidates an unfinished iterator on any mutation', () => {
    const bitset = create({ items: [1, 2, 3] })
    const iterator = bitset.values()

    expect(iterator.next()).toStrictEqual({ done: false, value: 1 })
    bitset.add(9)

    expect(captureError(() => iterator.next())).toStrictEqual(invalidInput('MODIFIED_DURING_ITERATION'))
    expect([...bitset.values()]).toStrictEqual([1, 2, 3, 9])
  })

  it('does not invalidate an iterator on a read', () => {
    const bitset = create({ items: [1, 2, 3] })
    const iterator = bitset.values()

    bitset.has(1)
    bitset.rank(2)
    bitset.at(0)
    bitset.ceiling(0)

    expect([...iterator]).toStrictEqual([1, 2, 3])
  })

  it('exposes one function as values, keys, and the iteration protocol', () => {
    const bitset = create({ items: [1, 2] })

    expect(bitset.keys).toBe(bitset.values)
    expect(bitset[Symbol.iterator]).toBe(bitset.values)
  })

  it('freezes its interface and allows destructuring', () => {
    const bitset = create({ items: [1] })
    const { has, addAll, values } = bitset

    expect(Object.isFrozen(bitset)).toBe(true)
    expect(has(1)).toBe(true)
    expect(addAll([2])).toBe(1)
    expect([...values()]).toStrictEqual([1, 2])
  })

  it('rejects every value that is not an id where it validates', () => {
    const bitset = create()
    const rejected: readonly unknown[] = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, BITSET_MAX_BOUND, 2 ** 53]

    for (const value of rejected) {
      const codes: BitsetInvalidInputErrorCode[] = []
      for (const probe of [
        () => bitset.add(value as number),
        () => bitset.delete(value as number),
        () => bitset.rank(value as number),
        () => bitset.addAll([value as number]),
      ]) {
        const error = captureError(probe) as { readonly code: BitsetInvalidInputErrorCode }
        codes.push(error.code)
      }

      expect(codes).toStrictEqual(['INVALID_ID', 'INVALID_ID', 'INVALID_ID', 'INVALID_ID'])
      expect(bitset.size).toBe(0)
    }
  })

  it('rejects a position it cannot read', () => {
    const bitset = create({ items: [4, 8] })

    expect(bitset.at(0)).toBe(4)
    expect(bitset.at(-1)).toBe(8)
    expect(bitset.at(-2)).toBe(4)

    for (const position of [2, -3, 1.5, Number.NaN]) {
      expect(captureError(() => bitset.at(position))).toStrictEqual(invalidInput('INVALID_INDEX'))
    }
  })

  it('counts ids at or below an argument for rank', () => {
    const bitset = create({ items: [2, 5, 9] })

    expect(bitset.rank(0)).toBe(0)
    expect(bitset.rank(2)).toBe(1)
    expect(bitset.rank(3)).toBe(1)
    expect(bitset.rank(9)).toBe(3)
    expect(bitset.rank(BITSET_MAX_ID)).toBe(3)
  })

  it('reads the next id at or above a bound, including past the end', () => {
    const bitset = create({ items: [2, 5, 9] })

    expect(bitset.ceiling(0)).toBe(2)
    expect(bitset.ceiling(2)).toBe(2)
    expect(bitset.ceiling(3)).toBe(5)
    expect(bitset.ceiling(10)).toBeUndefined()
    expect(bitset.ceiling(BITSET_MAX_BOUND)).toBeUndefined()
    expect(captureError(() => bitset.ceiling(-1))).toStrictEqual(invalidInput('INVALID_ID'))
  })

  it('releases storage on clear and keeps working afterwards', () => {
    const bitset = create({ items: [1, 2, 3] })

    bitset.clear()
    expect(bitset.size).toBe(0)
    expect([...bitset]).toStrictEqual([])

    bitset.add(7)
    expect([...bitset]).toStrictEqual([7])
  })
})

describe('cross-layout algebra', () => {
  it('compares a dense bitset with a roaring one', () => {
    const dense = denseBitset({ items: [1, 2, 3] })
    const roaring = roaringBitset({ items: [2, 3, 4] })

    expect(dense.intersectionSize(roaring)).toBe(2)
    expect(dense.isSubsetOf(roaring)).toBe(false)
    expect(dense.isDisjointFrom(roaring)).toBe(false)
    expect(roaring.intersectionSize(dense)).toBe(2)
    expect(roaring.deleteAll([4])).toBe(1)
    expect(roaring.addAll([1])).toBe(1)
    expect(dense.equals(roaring)).toBe(true)
  })

  it('reports disjoint bitsets and empty intersections', () => {
    const left = roaringBitset({ items: [0, 65_536] })
    const right = denseBitset({ items: [1, 65_537] })

    expect(left.isDisjointFrom(right)).toBe(true)
    expect(left.intersectionSize(right)).toBe(0)
    expect(left.isSubsetOf(right)).toBe(false)
    expect(roaringBitset().isSubsetOf(left)).toBe(true)
  })
})
