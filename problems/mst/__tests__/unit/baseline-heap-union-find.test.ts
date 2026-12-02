import { describe, expect, it } from 'bun:test'
import { baselineHeap, baselineUnionFind, weightOrder } from 'src'

describe('baselineHeap', () => {
  it('deletes a queued vertex and lets it be reinserted', () => {
    const queue = baselineHeap(weightOrder, [
      [0, 0],
      [1, 1],
      [2, 2],
    ])

    expect(queue.delete(1)).toBe(true)
    expect(queue.delete(1)).toBe(false)
    queue.push(3, 1)
    expect(Array.from({ length: queue.size }, () => queue.pop())).toEqual([0, 2, 1])
  })

  it('handles both directions of key updates and reusable vertex IDs', () => {
    const queue = baselineHeap(weightOrder, [
      [2, 10],
      [1, 30],
    ])

    expect(queue.peek()).toBe(30)
    expect(queue.peekEntry()).not.toBe(queue.peekEntry())
    queue.updateKey(3, 30)
    expect(queue.peekEntry()).toEqual([2, 10])
    queue.updateKey(0, 30)
    expect(queue.keyOf(30)).toBe(0)
    expect(queue.popEntry()).toEqual([0, 30])
    expect(queue.has(30)).toBe(false)
    queue.push(1, 30)
    expect(queue.pop()).toBe(30)
    expect(queue.pop()).toBe(10)
    expect(queue.size).toBe(0)
  })

  it('reports empty, duplicate and missing inputs through the factory contract', () => {
    const queue = baselineHeap(weightOrder, [[1, 0]])

    expect(() => queue.push(2, 0)).toThrowError(expect.objectContaining({ code: 'DUPLICATE_VALUE' }))
    expect(() => queue.keyOf(1)).toThrowError(expect.objectContaining({ code: 'VALUE_NOT_FOUND' }))
    expect(() => queue.updateKey(0, 1)).toThrowError(expect.objectContaining({ code: 'VALUE_NOT_FOUND' }))
    queue.pop()
    expect(() => queue.peekEntry()).toThrowError(expect.objectContaining({ code: 'EMPTY' }))
    expect(() => queue.pop()).toThrowError(expect.objectContaining({ code: 'EMPTY' }))
  })
})

describe('baselineUnionFind', () => {
  it('exposes a dense domain, representatives and groups after unions', () => {
    const sets = baselineUnionFind(4)

    expect(Array.from(sets.elements())).toEqual([0, 1, 2, 3])
    expect(sets.has(4)).toBe(false)
    expect(sets.unite(2, 3)).toBe(true)
    expect(sets.unite(2, 1)).toBe(true)
    expect(sets.unite(1, 3)).toBe(false)
    expect(sets.setCount).toBe(2)
    expect(sets.areConnected(1, 3)).toBe(true)
    expect(sets.sets()).toEqual(
      new Map([
        [0, [0]],
        [sets.find(3), [1, 2, 3]],
      ]),
    )
    expect(() => sets.find(0.5)).toThrowError(expect.objectContaining({ code: 'ELEMENT_NOT_FOUND' }))
  })
})
