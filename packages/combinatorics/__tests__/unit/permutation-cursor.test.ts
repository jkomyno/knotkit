import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { nextPermutation, permutationCursor } from '../../src'

describe('permutationCursor', () => {
  it('starts from a sorted copy and steps through every distinct arrangement once', () => {
    const values = [2, 1, 1]
    const cursor = permutationCursor(values)
    const visited: number[][] = []

    do {
      visited.push([...cursor.current])
    } while (cursor.step())

    expect(visited).toEqual([
      [1, 1, 2],
      [1, 2, 1],
      [2, 1, 1],
    ])
    expect(values).toEqual([2, 1, 1])
    expect(cursor.current).toEqual([1, 1, 2])
  })

  it('steps through the same order as nextPermutation', () => {
    const cursor = permutationCursor([3, 1, 2, 4])
    const values = [1, 2, 3, 4]

    while (nextPermutation(values)) {
      expect(cursor.step()).toBe(true)
      expect(cursor.current).toEqual(values)
    }

    expect(cursor.step()).toBe(false)
  })

  it('treats 0 and -0 as one value, so the wrap exchanges them and both APIs stop at once', () => {
    const values = [0, -0]
    const cursor = permutationCursor([0, -0])

    expect(nextPermutation(values)).toBe(false)
    expect(Object.is(values[0], -0)).toBe(true)
    expect(cursor.step()).toBe(false)
    expect(Object.is(cursor.current[0], -0)).toBe(true)
  })

  it('checks the copy it keeps, not a second read of the caller array', () => {
    let reads = 0
    const values = [1, 2]

    Object.defineProperty(values, 0, {
      get: () => {
        reads += 1
        return reads === 1 ? 1 : Number.NaN
      },
    })

    const cursor = permutationCursor(values)

    expect(cursor.current.some(Number.isNaN)).toBe(false)
  })

  it('checks the values when it is created', () => {
    expect(captureError(() => permutationCursor([1, Number.NaN]))).toMatchObject({
      code: 'INVALID_PERMUTATION',
      message: 'permutationCursor: values[1] must be a number other than NaN, received NaN',
    })
    expect(() => permutationCursor(Array<number>(2))).toThrowError(
      expect.objectContaining({ code: 'INVALID_PERMUTATION' }),
    )
  })
})
