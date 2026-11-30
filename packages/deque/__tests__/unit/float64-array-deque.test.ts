import { describe, expect, it } from 'bun:test'
import { float64ArrayDeque } from '../../src'
import { captureError, invalidInput } from './helpers/harness'

describe('float64ArrayDeque', () => {
  it('stores NaN and negative zero as given', () => {
    const deque = float64ArrayDeque({ items: [Number.NaN, -0] })

    expect(deque.peekFront()).toBeNaN()
    expect(Object.is(deque.peekBack(), -0)).toBe(true)
  })

  it.each([
    ['a string', '3'],
    ['an object', {}],
    ['a bigint', 3n],
    ['undefined', undefined],
  ] as const)('rejects %s with INVALID_VALUE, leaving the deque unchanged', (_label, value) => {
    const deque = float64ArrayDeque({ items: [1] })

    expect(captureError(() => deque.pushBack(value as never))).toEqual(invalidInput('INVALID_VALUE'))
    expect(captureError(() => deque.pushFront(value as never))).toEqual(invalidInput('INVALID_VALUE'))
    expect([...deque]).toEqual([1])
  })
})
