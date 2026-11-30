import { describe, expect, it } from 'bun:test'
import { DEQUE_MAX_CAPACITY } from '../../src'
import { captureError, factories, invalidInput } from './helpers/harness'
import { applyToModel, dequeModel } from './helpers/model'

describe.each(factories)('%s', (kind, create) => {
  it('reports its kind, an empty size, and an unbounded capacity by default', () => {
    const deque = create()

    expect(deque.kind).toBe(kind)
    expect(deque.size).toBe(0)
    expect(deque.capacity).toBe(Number.POSITIVE_INFINITY)
  })

  it('evicts the opposite end when full and returns the evicted element', () => {
    const deque = create({ capacity: 3, items: [1, 2, 3] })

    expect(deque.pushBack(4)).toBe(1)
    expect([...deque]).toEqual([2, 3, 4])
    expect(deque.pushFront(0)).toBe(4)
    expect([...deque]).toEqual([0, 2, 3])
    expect(deque.capacity).toBe(3)
  })

  it('returns undefined from a push that evicts nothing', () => {
    const bounded = create({ capacity: 2 })
    const unbounded = create()

    expect(bounded.pushBack(1)).toBeUndefined()
    expect(bounded.pushFront(0)).toBeUndefined()
    expect(unbounded.pushBack(1)).toBeUndefined()
  })

  it('returns the previous element from every push after the first at capacity 1', () => {
    const deque = create({ capacity: 1 })

    expect(deque.pushBack(1)).toBeUndefined()
    expect(deque.pushFront(2)).toBe(1)
    expect(deque.pushBack(3)).toBe(2)
    expect(deque.pushFront(4)).toBe(3)
    expect([...deque]).toEqual([4])
  })

  it('evicts the right element after a bounded deque grows past its starting storage', () => {
    const deque = create({ capacity: 12 })
    const model = dequeModel(12)

    for (let value = 0; value < 30; value += 1) {
      const op = value % 2 === 0 ? 'pushBack' : 'pushFront'

      expect({ value: deque[op](value) }).toEqual<unknown>(applyToModel(model, { op, value }))
    }

    expect([...deque]).toEqual(model.items)
  })

  it('keeps only the last capacity items it was constructed with', () => {
    expect([...create({ capacity: 2, items: [1, 2, 3, 4] })]).toEqual([3, 4])
    expect(create({ items: [] }).size).toBe(0)
  })

  it('keeps its order while it grows across the wrap point', () => {
    const deque = create()

    for (let value = 0; value < 5; value += 1) {
      deque.pushBack(value)
    }

    for (let pops = 0; pops < 3; pops += 1) {
      deque.popFront()
    }

    for (let value = 5; value < 15; value += 1) {
      deque.pushBack(value)
    }

    deque.pushFront(-1)

    expect([...deque]).toEqual([-1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    expect(deque.at(0)).toBe(-1)
    expect(deque.at(-1)).toBe(14)
  })

  it('pops at the back what was pushed at the front of an empty deque', () => {
    const deque = create()

    deque.pushFront(7)

    expect(deque.popBack()).toBe(7)
    expect(deque.size).toBe(0)
  })

  it.each(['popBack', 'popFront', 'peekBack', 'peekFront'] as const)(
    'throws EMPTY from %s on an empty deque',
    (member) => {
      const deque = create()

      expect(captureError(() => deque[member]())).toEqual(invalidInput('EMPTY'))
      expect(deque.size).toBe(0)
    },
  )

  it('reads by index from the front and, with a negative index, from the back', () => {
    const deque = create({ items: [10, 20, 30] })

    expect(deque.at(0)).toBe(10)
    expect(deque.at(-0)).toBe(10)
    expect(deque.at(2)).toBe(30)
    expect(deque.at(-1)).toBe(30)
    expect(deque.at(-3)).toBe(10)
  })

  it.each([3, -4, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('throws INVALID_INDEX for index %s', (index) => {
    const deque = create({ items: [10, 20, 30] })

    expect(captureError(() => deque.at(index))).toEqual(invalidInput('INVALID_INDEX'))
  })

  it.each([0, -1, 1.5, Number.NaN, Number.NEGATIVE_INFINITY, DEQUE_MAX_CAPACITY + 1])(
    'throws INVALID_CAPACITY for capacity %s',
    (capacity) => {
      expect(captureError(() => create({ capacity }))).toEqual(invalidInput('INVALID_CAPACITY'))
    },
  )

  it('names the valid range, and that negative indexes count from the back, when at is out of range', () => {
    expect(() => create({ items: [10, 20, 30] }).at(3)).toThrowError(
      /from -3 to 2; a negative index counts from the back/,
    )
    expect(() => create().at(-1)).toThrowError(/the deque is empty/)
  })

  it('keeps order when it grows while the ring is wrapped', () => {
    const deque = create()

    for (let value = 1; value <= 6; value += 1) {
      deque.pushBack(value)
    }

    deque.popFront()
    deque.popFront()
    deque.pushBack(7)
    deque.pushBack(8)
    deque.pushBack(9)
    deque.pushBack(10)
    deque.pushFront(2)
    deque.pushFront(1)

    expect([...deque]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('accepts Infinity as the capacity an unbounded deque reports', () => {
    const unbounded = create({ items: [1, 2, 3] })
    const copy = create({ capacity: unbounded.capacity, items: unbounded })

    expect(copy.capacity).toBe(Number.POSITIVE_INFINITY)
    expect([...copy]).toEqual([1, 2, 3])
  })

  it('accepts the maximum capacity without allocating storage for it', () => {
    const deque = create({ capacity: DEQUE_MAX_CAPACITY })

    deque.pushBack(1)

    expect(deque.capacity).toBe(DEQUE_MAX_CAPACITY)
    expect([...deque]).toEqual([1])
  })

  it('empties on clear and behaves as a fresh deque afterwards, keeping its capacity', () => {
    const deque = create({ capacity: 3, items: [1, 2, 3] })

    deque.clear()

    expect(deque.size).toBe(0)
    expect(deque.capacity).toBe(3)
    expect(deque.pushBack(4)).toBeUndefined()
    expect([...deque]).toEqual([4])
  })

  it('exposes Symbol.iterator as the same function as values', () => {
    const deque = create()

    expect(deque[Symbol.iterator]).toBe(deque.values)
  })

  it.each([
    ['pushBack', (deque: ReturnType<typeof create>) => deque.pushBack(9)],
    ['pushFront', (deque: ReturnType<typeof create>) => deque.pushFront(9)],
    ['popBack', (deque: ReturnType<typeof create>) => deque.popBack()],
    ['popFront', (deque: ReturnType<typeof create>) => deque.popFront()],
    ['clear', (deque: ReturnType<typeof create>) => deque.clear()],
  ] as const)('throws MODIFIED_DURING_ITERATION from an iterator stepped after %s', (_member, mutate) => {
    const deque = create({ items: [1, 2, 3] })
    const iterator = deque.values()

    iterator.next()
    mutate(deque)

    expect(captureError(() => iterator.next())).toEqual(invalidInput('MODIFIED_DURING_ITERATION'))
  })

  it('throws MODIFIED_DURING_ITERATION after an eviction, even before the first step', () => {
    const deque = create({ capacity: 2, items: [1, 2] })
    const iterator = deque.values()

    deque.pushBack(3)

    expect(captureError(() => iterator.next())).toEqual(invalidInput('MODIFIED_DURING_ITERATION'))
  })

  it('detects mutation after yielding the last value and closes after the error', () => {
    const deque = create({ items: [1] })
    const iterator = deque.values()

    expect(iterator.next()).toEqual({ done: false, value: 1 })
    deque.popFront()

    expect(captureError(() => iterator.next())).toEqual(invalidInput('MODIFIED_DURING_ITERATION'))
    expect(iterator.next()).toEqual({ done: true, value: undefined })
  })

  it('closes a partially consumed iterator on early exit', () => {
    const deque = create({ items: [1, 2] })
    const iterator = deque.values()
    const [first] = iterator

    deque.pushBack(3)

    expect(first).toBe(1)
    expect(iterator.next()).toEqual({ done: true, value: undefined })
  })

  it('keeps iterating through reads, and leaves a finished iterator finished', () => {
    const deque = create({ items: [1, 2] })
    const iterator = deque.values()

    deque.at(0)
    deque.peekFront()
    deque.peekBack()

    expect([...iterator]).toEqual([1, 2])
    deque.pushBack(3)
    expect(iterator.next()).toEqual({ done: true, value: undefined })
    expect([...deque]).toEqual([1, 2, 3])
  })

  it('freezes the deque and keeps its members working when destructured', () => {
    const deque = create()
    const { pushBack, popFront } = deque

    pushBack(1)

    expect(Object.isFrozen(deque)).toBe(true)
    expect(popFront()).toBe(1)
  })
})
