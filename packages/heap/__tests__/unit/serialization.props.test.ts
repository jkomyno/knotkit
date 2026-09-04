import fc from 'fast-check'
import { test } from 'vitest'
import {
  deserializeHeapJson,
  deserializePriorityQueueJson,
  numberOrder,
  serializeHeapJson,
  serializePriorityQueueJson,
} from 'src'
import { drain, factories, isNondecreasing, pqFactories, throughJson } from './helpers/harness'

/** JSON-safe integer elements: duplicates common, magnitudes varied, no NaN/-0/undefined. */
const valuesArb = fc.array(fc.integer({ min: -1_000, max: 1_000 }), { maxLength: 100 })

/**
 * Entries with unique values: keys are generated freely (duplicates allowed),
 * values derive from the index so they can never collide — initial entries
 * with duplicate values throw DUPLICATE_VALUE by contract.
 */
const entriesArb = fc
  .array(fc.integer({ min: -500, max: 500 }), { maxLength: 60 })
  .map((keys) => keys.map((key, index) => [key, `v${index}`] as const))
/** Whether two drained sequences carry the same multiset of numbers. */
function sameNumberMultiset(left: readonly number[], right: readonly number[]): boolean {
  return JSON.stringify(left.toSorted((a, b) => a - b)) === JSON.stringify(right.toSorted((a, b) => a - b))
}

/** Canonical JSON form of an entry multiset, so two drains compare equal regardless of pair order. */
function canonicalEntryMultiset(entries: readonly (readonly [number, string])[]): string {
  return JSON.stringify(entries.toSorted((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)))
}

/** Whether two drained entry sequences carry the same multiset of [key, value] pairs. */
function sameEntryMultiset(
  left: readonly (readonly [number, string])[],
  right: readonly (readonly [number, string])[],
): boolean {
  return canonicalEntryMultiset(left) === canonicalEntryMultiset(right)
}

/** The keys of a drained entry sequence, in drain order. */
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
