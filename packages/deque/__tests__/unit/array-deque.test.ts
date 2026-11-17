import { arrayDeque } from 'src'
import { captureError, invalidInput } from './helpers/harness'

describe('arrayDeque', () => {
  it('holds elements of any type', () => {
    const deque = arrayDeque<string | null>({ items: ['a', null] })
    deque.pushFront('z')

    expect([...deque]).toEqual(['z', 'a', null])
  })

  it('rejects undefined at either end and in its items, leaving the deque unchanged', () => {
    const deque = arrayDeque<number | undefined>({ items: [1] })

    expect(captureError(() => deque.pushBack(undefined))).toEqual(invalidInput('INVALID_VALUE'))
    expect(captureError(() => deque.pushFront(undefined))).toEqual(invalidInput('INVALID_VALUE'))
    expect([...deque]).toEqual([1])
    expect(captureError(() => arrayDeque({ items: [1, undefined] }))).toEqual(invalidInput('INVALID_VALUE'))
  })

  it('leaves an iterator usable after a rejected push', () => {
    const deque = arrayDeque<number | undefined>({ items: [1, 2] })
    const iterator = deque.values()
    captureError(() => deque.pushBack(undefined))

    expect([...iterator]).toEqual([1, 2])
  })
})
