import assert from 'node:assert/strict'
import fc from 'fast-check'
import { layoutRows } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { DENSE_INTEGER_PRIORITY_QUEUE_KINDS, __DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS, numberOrder } from '../../src'
import { referencePriorityQueue } from './helpers/pq-model'

const actions = fc.array(
  fc.tuple(
    fc.constantFrom('push', 'lower', 'raise', 'pop', 'delete', 'clear'),
    fc.integer({ min: -1, max: 8 }),
    fc.integer(),
  ),
  { maxLength: 100 },
)

describe.each(layoutRows(DENSE_INTEGER_PRIORITY_QUEUE_KINDS, __DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS))(
  '%s',
  (_kind, create) => {
    it('matches a reference queue across interleaved updates and rejected operations', () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 8 }), actions, (capacity, operations) => {
          const queue = create(capacity, numberOrder)
          const model = referencePriorityQueue<number, number>(numberOrder)

          for (const [action, value, key] of operations) {
            if (action === 'push') {
              if (value < 0 || value >= capacity) {
                assert.throws(() => queue.push(key, value), { code: 'INVALID_VALUE' })
              } else if (model.has(value)) {
                assert.throws(() => queue.push(key, value), { code: 'DUPLICATE_VALUE' })
              } else {
                queue.push(key, value)
                model.push(key, value)
              }
            } else if (action === 'lower' || action === 'raise') {
              if (model.has(value)) {
                const amount = action === 'lower' ? -Math.abs(key) : Math.abs(key)
                const updated = model.keyOf(value) + amount

                queue.updateKey(updated, value)
                model.updateKey(updated, value)
              } else {
                assert.throws(() => queue.updateKey(key, value), { code: 'VALUE_NOT_FOUND' })
              }
            } else if (action === 'delete') {
              assert.equal(queue.delete(value), model.delete(value))
            } else if (action === 'clear') {
              queue.clear()
              model.drain()
            } else if (model.size > 0) {
              const [removedKey, removedValue] = queue.popEntry()

              assert.equal(removedKey, model.peekEntry().key)
              assert.equal(model.removeExact(removedValue).key, removedKey)
            } else {
              assert.throws(() => queue.pop(), { code: 'EMPTY' })
            }

            assert.equal(queue.size, model.size)

            for (let id = 0; id < capacity; id++) {
              assert.equal(queue.has(id), model.has(id))

              if (model.has(id)) {
                assert.equal(queue.keyOf(id), model.keyOf(id))
              }
            }

            if (model.size > 0) {
              assert.equal(queue.peekEntry()[0], model.peekEntry().key)
            }
          }
        }),
      )
    })

    it('keeps drain order after deleting a dense value from another branch', () => {
      const entries = [0, 5, 1, 9, 8, 4, 2].map((key, value) => [key, value] as const)
      const queue = create(entries.length, numberOrder, entries)

      expect(queue.delete(0.5)).toBe(false)
      expect(queue.delete(3)).toBe(true)
      expect(queue.delete(3)).toBe(false)
      expect(Array.from({ length: queue.size }, () => queue.pop())).toEqual([0, 2, 6, 5, 1, 4])
    })

    it('heapifies supplied entries under the numeric total order', () => {
      const queue = create(6, numberOrder, [
        [NaN, 5],
        [1, 3],
        [Infinity, 1],
        [-Infinity, 2],
        [-0, 0],
      ])

      expect(Array.from({ length: queue.size }, () => queue.pop())).toEqual([2, 0, 3, 1, 5])
      expect(() => create(-1, numberOrder)).toThrow(expect.objectContaining({ code: 'INVALID_CAPACITY' }))
      expect(() =>
        create(1, numberOrder, [
          [1, 0],
          [2, 0],
        ]),
      ).toThrow(expect.objectContaining({ code: 'DUPLICATE_VALUE' }))
      expect(() => queue.push(1, 0.5)).toThrow(expect.objectContaining({ code: 'INVALID_VALUE' }))
      expect(() => queue.keyOf(6)).toThrow(expect.objectContaining({ code: 'VALUE_NOT_FOUND' }))
    })
  },
)
