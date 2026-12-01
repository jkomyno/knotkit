import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { tupleCursor } from '../../src'

describe('tupleCursor', () => {
  it('starts at all zeros and steps through the Cartesian product with the last digit fastest', () => {
    const cursor = tupleCursor([2, 3])
    const visited: number[][] = []

    do {
      visited.push([...cursor.current])
    } while (cursor.step())

    expect(visited).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ])
    expect(cursor.current).toEqual([0, 0])
  })

  it('keeps its own copy of the radices', () => {
    const radices = [2]
    const cursor = tupleCursor(radices)

    radices[0] = 9

    expect(cursor.step()).toBe(true)
    expect(cursor.step()).toBe(false)
  })

  it('checks the copy it keeps, not the iterator of the caller array', () => {
    const radices = [2]

    Object.defineProperty(radices, Symbol.iterator, {
      value: function* () {
        yield Number.POSITIVE_INFINITY
      },
    })

    const cursor = tupleCursor(radices)

    expect(cursor.step()).toBe(true)
    expect(cursor.step()).toBe(false)
  })

  it('has one empty tuple when there are no radices', () => {
    const cursor = tupleCursor([])

    expect(cursor.current).toEqual([])
    expect(cursor.step()).toBe(false)
  })

  it('checks the radices when it is created', () => {
    expect(captureError(() => tupleCursor([2, 0]))).toMatchObject({
      code: 'INVALID_TUPLE',
      message: 'tupleCursor: radices[1] must be a positive safe integer, received 0',
    })
  })
})
