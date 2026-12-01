import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { CombinatoricsInvalidInputError, nextCombination } from '../../src'

const moduleName = 'knotkit/combinatorics'
const invalidCombination = expect.objectContaining({
  moduleName,
  _tag: 'InvalidInputError',
  code: 'INVALID_COMBINATION',
})
const invalidCount = expect.objectContaining({ moduleName, _tag: 'InvalidInputError', code: 'INVALID_COUNT' })

function visit(n: number, k: number): number[][] {
  const indices = Array.from({ length: k }, (_, index) => index)
  const visited: number[][] = []

  do {
    visited.push([...indices])
  } while (nextCombination(indices, n))

  return visited
}

describe('nextCombination', () => {
  it('visits every combination of 3 from 5 items in lexicographic order', () => {
    expect(visit(5, 3)).toEqual([
      [0, 1, 2],
      [0, 1, 3],
      [0, 1, 4],
      [0, 2, 3],
      [0, 2, 4],
      [0, 3, 4],
      [1, 2, 3],
      [1, 2, 4],
      [1, 3, 4],
      [2, 3, 4],
    ])
  })

  it('rewrites the last combination to the first and returns false', () => {
    const indices = [2, 3, 4]

    expect(nextCombination(indices, 5)).toBe(false)
    expect(indices).toEqual([0, 1, 2])
  })

  it('steps from a combination in the middle of the order', () => {
    const indices = [0, 3, 4]

    expect(nextCombination(indices, 5)).toBe(true)
    expect(indices).toEqual([1, 2, 3])
  })

  it('treats the empty selection and the full selection as the only combination', () => {
    expect(visit(4, 0)).toEqual([[]])
    expect(visit(0, 0)).toEqual([[]])
    expect(visit(3, 3)).toEqual([[0, 1, 2]])
  })

  it('throws the package input error', () => {
    expect(captureError(() => nextCombination([1, 0], 2))).toBeInstanceOf(CombinatoricsInvalidInputError)
  })

  it('rejects indices that are not a combination of k from n items', () => {
    for (const indices of [[1, 1], [2, 1], [0, 5], [-1, 2], [0.5, 2], [Number.NaN], [0, 1, 2, 3, 4, 5]]) {
      expect(() => nextCombination(indices, 5)).toThrowError(invalidCombination)
    }
  })

  it('rejects an item count that is not a non-negative safe integer', () => {
    for (const n of [-1, 1.5, Number.NaN, 2 ** 53]) {
      expect(() => nextCombination([], n)).toThrowError(invalidCount)
    }
  })

  it('rejects an index that is not a number with the package error', () => {
    const indices = [Symbol('index')] as unknown as number[]

    expect(captureError(() => nextCombination(indices, 1))).toMatchObject({
      code: 'INVALID_COMBINATION',
      message: 'nextCombination: indices[0] must be an integer from 0 to 0, received symbol',
    })
  })

  it('names the offending position and value in the message', () => {
    expect(captureError(() => nextCombination([0, 3, 3], 5))).toMatchObject({
      message: 'nextCombination: indices[2] must be an integer from 4 to 4, received 3',
    })
  })
})
