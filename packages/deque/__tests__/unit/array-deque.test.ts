import { arrayDeque } from 'src'
import { captureError, invalidInput } from './helpers/harness'

describe('arrayDeque', () => {
  it('holds elements of any type', () => {
    const deque = arrayDeque<string | null>({ items: ['a', null] })
    deque.pushFront('z')

    expect([...deque]).toEqual(['z', 'a', null])
  })

  it('rejects undefined at compile time and at runtime, leaving the deque unchanged', () => {
    // @ts-expect-error undefined is not a storable element type
    arrayDeque<number | undefined>()
    const deque = arrayDeque<number>({ items: [1] })
    // A caller outside the type system, or one that widens the type, still gets a code.
    const untyped = deque as unknown as {
      pushBack: (value: unknown) => unknown
      pushFront: (value: unknown) => unknown
    }

    expect(captureError(() => untyped.pushBack(undefined))).toEqual(invalidInput('INVALID_VALUE'))
    expect(captureError(() => untyped.pushFront(undefined))).toEqual(invalidInput('INVALID_VALUE'))
    expect([...deque]).toEqual([1])
    expect(captureError(() => arrayDeque({ items: [1, undefined as unknown as number] }))).toEqual(
      invalidInput('INVALID_VALUE'),
    )
  })

  it('leaves an iterator usable after a rejected push', () => {
    const deque = arrayDeque<number>({ items: [1, 2] })
    const iterator = deque.values()
    captureError(() => (deque as unknown as { pushBack: (value: unknown) => unknown }).pushBack(undefined))

    expect([...iterator]).toEqual([1, 2])
  })
})
