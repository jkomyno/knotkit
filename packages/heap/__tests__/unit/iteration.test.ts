import assert from 'node:assert/strict'
import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { denseIntegerMinPriorityQueue, numberOrder } from '../../src'
import { factories, pqFactories } from './helpers/harness'

const sortedNumbers = (values: Iterable<number>): number[] => [...values].toSorted((a, b) => a - b)
const sortedPairs = (pairs: Iterable<readonly [number, string]>): Array<readonly [number, string]> =>
  [...pairs].toSorted((a, b) => a[1].localeCompare(b[1]))

describe.each(factories)('%s iteration and clear', (_name, make) => {
  it('exposes the iterator as the same function as values()', () => {
    const heap = make([3, 1, 2])

    expect(heap[Symbol.iterator]).toBe(heap.values)
  })

  it('walks the root first, every parent before its children, and does not mutate', () => {
    const heap = make([5, 3, 9, 1, 7, 3])
    const sizeBefore = heap.size
    const peekBefore = heap.peek()
    const walked = [...heap]

    expect(walked[0]).toBe(peekBefore)
    expect(sortedNumbers(walked)).toEqual([1, 3, 3, 5, 7, 9])
    expect(heap.size).toBe(sizeBefore)
    expect(heap.peek()).toBe(peekBefore)
    expect([...heap.values()]).toEqual(walked)
  })

  it('yields nothing from an empty heap and is lazy', () => {
    expect([...make()]).toEqual([])

    const heap = make([1, 2, 3])
    const iterator = heap.values()

    expect(iterator.next()).toEqual({ done: false, value: heap.peek() })
  })

  it('clears to size 0, accepts new pushes, and iterates only the new residents', () => {
    const heap = make([4, 2, 8])

    heap.clear()
    expect(heap.size).toBe(0)
    expect([...heap]).toEqual([])
    expect(() => heap.peek()).toThrow(expect.objectContaining({ code: 'EMPTY' }))

    heap.clear()
    expect(heap.size).toBe(0)

    heap.push(4)
    heap.push(1)
    expect(heap.size).toBe(2)
    expect(sortedNumbers(heap)).toEqual([1, 4])
  })

  it('matches the resident multiset across generated operation sequences', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.integer({ min: 0, max: 9 }), fc.constantFrom('pop', 'clear')), { maxLength: 60 }),
        (ops) => {
          const heap = make()
          const model: number[] = []

          for (const op of ops) {
            if (op === 'pop') {
              if (heap.size > 0) {
                const removed = heap.pop()

                model.splice(model.indexOf(removed), 1)
              }
            } else if (op === 'clear') {
              heap.clear()
              model.length = 0
            } else {
              heap.push(op)
              model.push(op)
            }

            const sizeBefore = heap.size
            const walked = [...heap]

            assert.deepEqual(sortedNumbers(walked), sortedNumbers(model))
            assert.equal(heap.size, sizeBefore)
            assert.equal(heap.size, model.length)

            if (heap.size > 0) {
              assert.equal(walked[0], heap.peek())
            }
          }
        },
      ),
    )
  })
})

describe.each(pqFactories)('%s iteration and clear', (_name, make) => {
  it('exposes the iterator as the same function as entries()', () => {
    const queue = make([[1, 'a']])

    expect(queue[Symbol.iterator]).toBe(queue.entries)
  })

  it('walks all entries with the root first, fresh tuples, and no mutation', () => {
    const queue = make([
      [5, 'e'],
      [1, 'a'],
      [3, 'c'],
      [4, 'd'],
    ])
    const walked = [...queue]

    expect(walked[0]).toEqual(queue.peekEntry())
    expect(sortedPairs(walked)).toEqual([
      [1, 'a'],
      [3, 'c'],
      [4, 'd'],
      [5, 'e'],
    ])
    expect(queue.size).toBe(4)
    expect(queue.keyOf('c')).toBe(3)

    const first = [...queue.entries()][0] as [number, string]

    first[0] = 99
    expect(queue.peekEntry()[0]).not.toBe(99)
  })

  it('clears to size 0 and lets every previously resident value be pushed again', () => {
    const queue = make([
      [2, 'x'],
      [1, 'y'],
    ])

    queue.keyOf('x')
    queue.clear()
    expect(queue.size).toBe(0)
    expect(queue.has('x')).toBe(false)
    expect([...queue]).toEqual([])
    expect(() => queue.pop()).toThrow(expect.objectContaining({ code: 'EMPTY' }))
    expect(() => queue.keyOf('x')).toThrow(expect.objectContaining({ code: 'VALUE_NOT_FOUND' }))

    queue.push(7, 'x')
    queue.push(3, 'y')
    expect(queue.size).toBe(2)
    expect(sortedPairs(queue)).toEqual([
      [7, 'x'],
      [3, 'y'],
    ])
    expect(() => queue.push(1, 'x')).toThrow(expect.objectContaining({ code: 'DUPLICATE_VALUE' }))
  })

  it('matches the resident entries across generated operation sequences', () => {
    const opArb = fc.oneof(
      fc.record({
        op: fc.constant('push' as const),
        key: fc.integer({ min: 0, max: 9 }),
        id: fc.nat(7),
      }),
      fc.record({
        op: fc.constant('update' as const),
        key: fc.integer({ min: 0, max: 9 }),
        id: fc.nat(7),
      }),
      fc.record({ op: fc.constantFrom('pop' as const, 'clear' as const) }),
    )

    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 60 }), (ops) => {
        const queue = make()
        const model = new Map<string, number>()

        for (const step of ops) {
          if (step.op === 'push') {
            const value = `v${step.id}`

            if (!model.has(value)) {
              queue.push(step.key, value)
              model.set(value, step.key)
            }
          } else if (step.op === 'update') {
            const value = `v${step.id}`

            if (model.has(value)) {
              queue.updateKey(step.key, value)
              model.set(value, step.key)
            }
          } else if (step.op === 'pop') {
            if (queue.size > 0) {
              model.delete(queue.pop())
            }
          } else {
            queue.clear()
            model.clear()
          }

          const peekBefore = queue.size > 0 ? queue.peekEntry() : undefined
          const walked = [...queue]

          assert.deepEqual(sortedPairs(walked), sortedPairs([...model].map(([value, key]) => [key, value] as const)))
          assert.equal(queue.size, model.size)
          assert.deepEqual(queue.size > 0 ? queue.peekEntry() : undefined, peekBefore)
        }
      }),
    )
  })
})

describe('denseIntegerMinPriorityQueue iteration and clear', () => {
  it('exposes the iterator as entries() and walks without mutating', () => {
    const queue = denseIntegerMinPriorityQueue(8, numberOrder, [
      [5, 3],
      [1, 6],
      [4, 0],
    ])
    const walked = [...queue]

    expect(queue[Symbol.iterator]).toBe(queue.entries)
    expect(walked[0]).toEqual(queue.peekEntry())
    expect(walked.toSorted((a, b) => a[1] - b[1])).toEqual([
      [4, 0],
      [5, 3],
      [1, 6],
    ])
    expect(queue.size).toBe(3)
  })

  it('clears, then accepts the same values again', () => {
    const queue = denseIntegerMinPriorityQueue(4, numberOrder, [
      [2, 1],
      [3, 2],
    ])

    queue.clear()
    expect(queue.size).toBe(0)
    expect([...queue]).toEqual([])
    queue.push(9, 1)
    expect([...queue]).toEqual([[9, 1]])
  })
})
