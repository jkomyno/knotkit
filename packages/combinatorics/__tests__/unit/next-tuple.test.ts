import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { CombinatoricsInvalidInputError, nextTuple } from '../../src'

const invalidTuple = expect.objectContaining({
  moduleName: 'knotkit/combinatorics',
  _tag: 'InvalidInputError',
  code: 'INVALID_TUPLE',
})

function visit(radices: readonly number[]): number[][] {
  const digits = radices.map(() => 0)
  const visited: number[][] = []

  do {
    visited.push([...digits])
  } while (nextTuple(digits, radices))

  return visited
}

describe('nextTuple', () => {
  it('visits every tuple of a 2 × 3 product with the last digit turning fastest', () => {
    expect(visit([2, 3])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ])
  })

  it('rewrites the last tuple to all zeros and returns false', () => {
    const digits = [1, 2, 0]

    expect(nextTuple(digits, [2, 3, 1])).toBe(false)
    expect(digits).toEqual([0, 0, 0])
  })

  it('carries into every digit that reached its radix', () => {
    const digits = [0, 2, 3]

    expect(nextTuple(digits, [2, 3, 4])).toBe(true)
    expect(digits).toEqual([1, 0, 0])
  })

  it('treats the empty tuple and a product of ones as a single tuple', () => {
    expect(visit([])).toEqual([[]])
    expect(visit([1, 1])).toEqual([[0, 0]])
  })

  it('throws the package input error', () => {
    expect(captureError(() => nextTuple([0], []))).toBeInstanceOf(CombinatoricsInvalidInputError)
  })

  it('rejects mismatched lengths, invalid radices, and digits outside their radix', () => {
    const cases: [number[], number[]][] = [
      [[0], []],
      [[0], [0]],
      [[0], [1.5]],
      [[0], [Number.NaN]],
      [[2], [2]],
      [[-1], [2]],
      [[0.5], [2]],
    ]

    for (const [digits, radices] of cases) {
      expect(() => nextTuple(digits, radices)).toThrowError(invalidTuple)
    }
  })

  it('rejects a radix that is not a number with the package error', () => {
    const radices = [Symbol('radix')] as unknown as number[]

    expect(captureError(() => nextTuple([0], radices))).toMatchObject({
      code: 'INVALID_TUPLE',
      message: 'nextTuple: radices[0] must be a positive safe integer, received symbol',
    })
  })

  it('names the offending position and value in the message', () => {
    expect(captureError(() => nextTuple([0, 4], [2, 3]))).toMatchObject({
      message: 'nextTuple: digits[1] must be an integer from 0 to 2, received 4',
    })
  })
})
