import { describe, test } from 'bun:test'
import { stringCodec, uint32Codec } from 'knotkit/wire'
import fc from 'fast-check'
import {
  __BINARY_HEAP_LAYOUTS,
  __BINARY_PRIORITY_QUEUE_LAYOUTS,
  __K_HEAP_LAYOUTS,
  __K_PRIORITY_QUEUE_LAYOUTS,
  type Heap,
  type PriorityQueue,
  numberOrder,
} from '../../src'
import { deserializeHeap, deserializePriorityQueue, serializeHeap, serializePriorityQueue } from '../../src/wire'

type HeapFactoryRow = readonly [string, (values: readonly number[]) => Heap<number>]

const heapFactories: readonly HeapFactoryRow[] = [
  ...Object.entries(__BINARY_HEAP_LAYOUTS).map(([kind, create]): HeapFactoryRow => [
    kind,
    (values: readonly number[]) => create(numberOrder, values),
  ]),
  ...Object.entries(__K_HEAP_LAYOUTS).map(([kind, create]): HeapFactoryRow => [
    kind,
    (values: readonly number[]) => create(4, numberOrder, values),
  ]),
]

type PriorityQueueFactoryRow = readonly [
  string,
  (entries: readonly (readonly [number, string])[]) => PriorityQueue<number, string>,
]

const priorityQueueFactories: readonly PriorityQueueFactoryRow[] = [
  ...Object.entries(__BINARY_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]): PriorityQueueFactoryRow => [
    kind,
    (entries: readonly (readonly [number, string])[]) => create(numberOrder, entries),
  ]),
  ...Object.entries(__K_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]): PriorityQueueFactoryRow => [
    kind,
    (entries: readonly (readonly [number, string])[]) => create(4, numberOrder, entries),
  ]),
]

const valuesArbitrary = fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 100 })
const entriesArbitrary = fc
  .array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 60 })
  .map((keys) => keys.map((key, index) => [key, `value-${index}`] as const))

describe.each(heapFactories)('%s binary heap properties', (_kind, create) => {
  test('preserves pop order and reaches a byte fixed point', () => {
    fc.assert(
      fc.property(valuesArbitrary, (values) => {
        const source = create(values)
        const bytes = serializeHeap(source, uint32Codec)
        const restored = deserializeHeap(bytes, numberOrder, { codec: uint32Codec })
        const serializedAgain = serializeHeap(restored, uint32Codec)

        if (!equalBytes(serializedAgain, bytes)) {
          return false
        }

        while (source.size > 0) {
          if (source.pop() !== restored.pop()) {
            return false
          }
        }

        return restored.size === 0
      }),
    )
  })
})

describe.each(priorityQueueFactories)('%s binary priority-queue properties', (_kind, create) => {
  test('preserves pop order and reaches a byte fixed point', () => {
    fc.assert(
      fc.property(entriesArbitrary, (entries) => {
        const source = create(entries)
        const bytes = serializePriorityQueue(source, uint32Codec, stringCodec)
        const restored = deserializePriorityQueue(bytes, numberOrder, {
          keyCodec: uint32Codec,
          valueCodec: stringCodec,
        })
        const serializedAgain = serializePriorityQueue(restored, uint32Codec, stringCodec)

        if (!equalBytes(serializedAgain, bytes)) {
          return false
        }

        while (source.size > 0) {
          if (JSON.stringify(source.popEntry()) !== JSON.stringify(restored.popEntry())) {
            return false
          }
        }

        return restored.size === 0
      }),
    )
  })
})

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}
