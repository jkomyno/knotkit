import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { CombinatoricsInvalidInputError, nextPermutation } from '../../src'

const invalidPermutation = expect.objectContaining({
  moduleName: 'knotkit/combinatorics',
  _tag: 'InvalidInputError',
  code: 'INVALID_PERMUTATION',
})

function visit(start: readonly number[]): number[][] {
  const values = [...start]
  const visited: number[][] = []

  do {
    visited.push([...values])
  } while (nextPermutation(values))

  return visited
}

describe('nextPermutation', () => {
  it('visits every ordering of three values in lexicographic order', () => {
    expect(visit([1, 2, 3])).toEqual([
      [1, 2, 3],
      [1, 3, 2],
      [2, 1, 3],
      [2, 3, 1],
      [3, 1, 2],
      [3, 2, 1],
    ])
  })

  it('visits each distinct arrangement of repeated values once', () => {
    expect(visit([1, 1, 2])).toEqual([
      [1, 1, 2],
      [1, 2, 1],
      [2, 1, 1],
    ])
    expect(visit([7, 7, 7])).toEqual([[7, 7, 7]])
  })

  it('rewrites the last arrangement in ascending order and returns false', () => {
    const values = [3, 2, 2, 1]

    expect(nextPermutation(values)).toBe(false)
    expect(values).toEqual([1, 2, 2, 3])
  })

  it('steps from an arrangement in the middle of the order', () => {
    const values = [1, 3, 5, 4, 2]

    expect(nextPermutation(values)).toBe(true)
    expect(values).toEqual([1, 4, 2, 3, 5])
  })

  it('treats an empty or single-value array as its only arrangement', () => {
    expect(visit([])).toEqual([[]])
    expect(visit([4])).toEqual([[4]])
  })

  it('throws the package input error', () => {
    expect(captureError(() => nextPermutation([Number.NaN]))).toBeInstanceOf(CombinatoricsInvalidInputError)
  })

  it('rejects a hole or a value that is not a number with the package error', () => {
    expect(() => nextPermutation(Array<number>(1))).toThrowError(invalidPermutation)
    expect(captureError(() => nextPermutation([Object.create(null)] as number[]))).toMatchObject({
      code: 'INVALID_PERMUTATION',
      message: 'nextPermutation: values[0] must be a number other than NaN, received object',
    })
  })

  it('rejects NaN anywhere in the values and names its position', () => {
    expect(() => nextPermutation([1, Number.NaN, 2])).toThrowError(invalidPermutation)
    expect(captureError(() => nextPermutation([2, 1, Number.NaN]))).toMatchObject({
      message: 'nextPermutation: values[2] must be a number other than NaN, received NaN',
    })
  })
})
