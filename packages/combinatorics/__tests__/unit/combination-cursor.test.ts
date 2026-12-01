import { describe, expect, it } from 'bun:test'
import { combinationCursor, combinations } from '../../src'

const code = (value: string) => expect.objectContaining({ moduleName: 'knotkit/combinatorics', code: value })

describe('combinationCursor', () => {
  it('starts at the first combination and steps through the same order as combinations', () => {
    const cursor = combinationCursor(5, 3)
    const visited: number[][] = []

    do {
      visited.push([...cursor.current])
    } while (cursor.step())

    expect(visited).toEqual([...combinations(5, 3)])
    expect(cursor.current).toEqual([0, 1, 2])
  })

  it('rewrites one array in place instead of replacing it', () => {
    const cursor = combinationCursor(4, 2)
    const { current } = cursor

    cursor.step()

    expect(cursor.current).toBe(current)
    expect(current).toEqual([0, 2])
  })

  it('has one combination when k is 0 or k equals n', () => {
    expect(combinationCursor(3, 0).step()).toBe(false)
    expect(combinationCursor(3, 3).step()).toBe(false)
  })

  it('checks its arguments when it is created', () => {
    expect(() => combinationCursor(-1, 0)).toThrowError(code('INVALID_COUNT'))
    expect(() => combinationCursor(3, 1.5)).toThrowError(code('INVALID_COUNT'))
    expect(() => combinationCursor(2, 3)).toThrowError(code('INVALID_COMBINATION'))
    expect(() => combinationCursor(2 ** 32, 2 ** 32)).toThrowError(code('COUNT_TOO_LARGE'))
  })
})
