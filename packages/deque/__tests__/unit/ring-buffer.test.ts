import { describe, expect, it } from 'bun:test'
import { createDeque } from '../../src/internal/ring-buffer'
import { arrayLayout } from '../../src/array-deque'
import { captureError, invalidInput } from './helpers/harness'

describe('createDeque', () => {
  it('throws MAX_CAPACITY_EXCEEDED when growth would pass the maximum, leaving the deque unchanged', () => {
    const deque = createDeque({ ...arrayLayout<number>(), maxSlots: 8 }, {})

    for (let value = 0; value < 8; value += 1) {
      deque.pushBack(value)
    }

    expect(captureError(() => deque.pushBack(8))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
    expect(captureError(() => deque.pushFront(8))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
    expect([...deque]).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })

  it('bounds cumulative slot work while a wrapped ring grows and evicts at either end', () => {
    const layout = arrayLayout<number>()

    let work = 0
    let slots = 0
    const deque = createDeque(
      {
        ...layout,
        allocate(length) {
          slots = length
          work += length
          return new Proxy(layout.allocate(length), {
            get(target, key, receiver) {
              if (typeof key === 'string' && /^\d+$/.test(key)) {
                work += 1
              }

              return Reflect.get(target, key, receiver)
            },
            set(target, key, value, receiver) {
              if (typeof key === 'string' && /^\d+$/.test(key)) {
                work += 1
              }

              return Reflect.set(target, key, value, receiver)
            },
          })
        },
      },
      { capacity: 65 },
    )
    const initial = work

    let operations = 0
    const measure = (push: boolean, step: () => unknown) => {
      const charge = 3 + (push && deque.size === slots && deque.size < deque.capacity ? 4 * slots : 0)
      const before = work

      step()
      expect(work - before).toBeLessThanOrEqual(charge)
      operations += 1
      expect(work - initial).toBeLessThanOrEqual(11 * operations)
    }

    for (let i = 0; i < 96; i += 1) {
      const [first, second] = i % 2 === 0 ? [deque.pushFront, deque.pushBack] : [deque.pushBack, deque.pushFront]

      measure(true, () => first(i))
      measure(true, () => second(i))
      measure(false, i % 2 === 0 ? deque.popFront : deque.popBack)
    }

    expect(deque.size).toBe(64)
  })

  it('caps an array layout at a power of two that V8 still backs with a flat buffer', () => {
    expect(arrayLayout<number>().maxSlots).toBe(2 ** 25)
  })

  it('maps a refused storage allocation to MAX_CAPACITY_EXCEEDED, not RangeError', () => {
    const layout = arrayLayout<number>()

    let allocations = 0
    const deque = createDeque(
      {
        ...layout,
        allocate: (length) => {
          allocations += 1

          if (allocations > 1) {
            throw new RangeError('Array buffer allocation failed')
          }

          return layout.allocate(length)
        },
      },
      {},
    )

    for (let value = 0; value < 8; value += 1) {
      deque.pushBack(value)
    }

    expect(captureError(() => deque.pushBack(8))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
    expect([...deque]).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })

  it('releases the slot an array deque pops or evicts from, and swaps in fresh storage on clear', () => {
    const layout = arrayLayout<object>()
    const storages: (object | undefined)[][] = []
    const deque = createDeque(
      {
        ...layout,
        allocate: (length) => {
          const storage = layout.allocate(length) as (object | undefined)[]

          storages.push(storage)
          return storage
        },
      },
      { capacity: 3 },
    )
    const popped = { name: 'popped' }
    const evicted = { name: 'evicted' }
    const kept = { name: 'kept' }

    deque.pushBack(popped)
    deque.popFront()
    expect(storages.at(-1)).not.toContain(popped)

    deque.pushBack(evicted)
    deque.pushBack(kept)
    deque.pushBack({ name: 'second' })
    deque.pushBack({ name: 'newest' })
    expect(storages).toHaveLength(1)
    expect(storages[0]).not.toContain(evicted)
    expect(storages[0]).toContain(kept)

    deque.clear()
    expect(storages).toHaveLength(2)
    expect(storages[1]).not.toContain(kept)
  })
})
