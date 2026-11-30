import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { numberOrder } from '../../src'
import {
  deserializeHeapJson,
  deserializePriorityQueueJson,
  serializeHeapJson,
  serializePriorityQueueJson,
} from '../../src/wire'
import { drain, factories, isNondecreasing, pqFactories, throughJson } from './helpers/harness'

const valuesArb = fc.array(fc.integer({ min: -1_000, max: 1_000 }), { maxLength: 100 })

const entriesArb = fc
  .array(fc.integer({ min: -500, max: 500 }), { maxLength: 60 })
  .map((keys) => keys.map((key, index) => [key, `v${index}`] as const))

function sameNumberMultiset(left: readonly number[], right: readonly number[]): boolean {
  return JSON.stringify(left.toSorted((a, b) => a - b)) === JSON.stringify(right.toSorted((a, b) => a - b))
}

function canonicalEntryMultiset(entries: readonly (readonly [number, string])[]): string {
  return JSON.stringify(entries.toSorted((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)))
}

function sameEntryMultiset(
  left: readonly (readonly [number, string])[],
  right: readonly (readonly [number, string])[],
): boolean {
  return canonicalEntryMultiset(left) === canonicalEntryMultiset(right)
}

function keysOf(entries: readonly (readonly [number, string])[]): readonly number[] {
  return entries.map(([key]) => key)
}

describe.each(factories)('%s serialization', (_name, make, effective) => {
  test('serialize→JSON→restore→serialize is a fixed point', () => {
    fc.assert(
      fc.property(valuesArb, (values) => {
        const payload = serializeHeapJson(make(values))
        const restored = deserializeHeapJson(throughJson(payload), numberOrder)

        return JSON.stringify(serializeHeapJson(restored)) === JSON.stringify(payload)
      }),
    )
  })

  test('a restored heap drains as the original drains, ties tolerated', () => {
    fc.assert(
      fc.property(valuesArb, (values) => {
        const heap = make(values)
        const payload = serializeHeapJson(heap)
        const restored = deserializeHeapJson(throughJson(payload), numberOrder)
        const originalDrain: number[] = []

        while (heap.size > 0) {
          originalDrain.push(heap.pop())
        }

        const restoredDrain = drain(restored)

        return (
          originalDrain.length === restoredDrain.length &&
          sameNumberMultiset(originalDrain, restoredDrain) &&
          isNondecreasing(restoredDrain, effective) &&
          isNondecreasing(originalDrain, effective)
        )
      }),
    )
  })
})

describe.each(pqFactories)('%s serialization', (_name, make, effective) => {
  test('serialize→JSON→restore→serialize is a fixed point', () => {
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const payload = serializePriorityQueueJson(make(entries))
        const restored = deserializePriorityQueueJson<number, string>(throughJson(payload), numberOrder)

        return JSON.stringify(serializePriorityQueueJson(restored)) === JSON.stringify(payload)
      }),
    )
  })

  test('a restored queue drains as the original drains, ties tolerated', () => {
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const queue = make(entries)
        const payload = serializePriorityQueueJson(queue)
        const restored = deserializePriorityQueueJson<number, string>(throughJson(payload), numberOrder)
        const originalDrain: (readonly [number, string])[] = []

        while (queue.size > 0) {
          originalDrain.push(queue.popEntry())
        }

        const restoredDrain: (readonly [number, string])[] = []

        while (restored.size > 0) {
          restoredDrain.push(restored.popEntry())
        }

        return (
          originalDrain.length === restoredDrain.length &&
          sameEntryMultiset(originalDrain, restoredDrain) &&
          isNondecreasing(keysOf(originalDrain), effective) &&
          isNondecreasing(keysOf(restoredDrain), effective)
        )
      }),
    )
  })
})
