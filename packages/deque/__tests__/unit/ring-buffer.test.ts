import { createDeque } from 'src/internal/ring-buffer'
import { arrayLayout } from 'src/array-deque'
import { captureError, invalidInput } from './helpers/harness'

describe('createDeque', () => {
  it('throws MAX_CAPACITY_EXCEEDED when growth would pass the maximum, leaving the deque unchanged', () => {
    const deque = createDeque({ ...arrayLayout<number>(), maxSlots: 8 }, {})
    for (let value = 0; value < 8; value += 1) deque.pushBack(value)

    expect(captureError(() => deque.pushBack(8))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
    expect(captureError(() => deque.pushFront(8))).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
    expect([...deque]).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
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
          if (allocations > 1) throw new RangeError('Array buffer allocation failed')
          return layout.allocate(length)
        },
      },
      {},
    )
    for (let value = 0; value < 8; value += 1) deque.pushBack(value)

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
