import { expect } from 'bun:test'
import { captureError, throughJson } from 'knotkit/testing'
import {
  HeapInvalidInputError,
  type Heap,
  maxKPriorityQueue,
  maxPriorityQueue,
  type Order,
  makeOrder,
  maxBinaryHeap,
  maxKHeap,
  minBinaryHeap,
  minKHeap,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
  type PriorityQueue,
  reverseOrder,
} from '../../../src'

export type HeapFactoryRow = readonly [
  name: string,
  make: (items?: Iterable<number>) => Heap<number>,
  effective: Order<number>,
]

export const factories: readonly HeapFactoryRow[] = [
  ['minBinaryHeap', (items) => minBinaryHeap(numberOrder, items), numberOrder],
  ['maxBinaryHeap', (items) => maxBinaryHeap(numberOrder, items), reverseOrder(numberOrder)],
  ['minKHeap(2)', (items) => minKHeap(2, numberOrder, items), numberOrder],
  ['minKHeap(4)', (items) => minKHeap(4, numberOrder, items), numberOrder],
  ['maxKHeap(2)', (items) => maxKHeap(2, numberOrder, items), reverseOrder(numberOrder)],
  ['maxKHeap(4)', (items) => maxKHeap(4, numberOrder, items), reverseOrder(numberOrder)],
]

export type PqFactoryRow = readonly [
  name: string,
  make: (entries?: Iterable<readonly [number, string]>) => PriorityQueue<number, string>,
  effective: Order<number>,
]

export const pqFactories: readonly PqFactoryRow[] = [
  ['minPriorityQueue', (entries) => minPriorityQueue(numberOrder, entries), numberOrder],
  ['maxPriorityQueue', (entries) => maxPriorityQueue(numberOrder, entries), reverseOrder(numberOrder)],
  ['minKPriorityQueue(4)', (entries) => minKPriorityQueue(4, numberOrder, entries), numberOrder],
  ['maxKPriorityQueue(4)', (entries) => maxKPriorityQueue(4, numberOrder, entries), reverseOrder(numberOrder)],
]

export { captureError, throughJson }

export function expectInvalidInput(fn: () => void, code: string): void {
  const error = captureError(fn)

  expect(error).toBeInstanceOf(HeapInvalidInputError)
  expect(error).toMatchObject({ code })
}

export function isNondecreasing<T>(values: readonly T[], order: Order<T>): boolean {
  return values.every((value, index) => index === 0 || order(values[index - 1], value) <= 0)
}

export interface PopDrainable<A> {
  readonly size: number
  pop(): A
}

export function drain<A>(heap: PopDrainable<A>): A[] {
  const drained: A[] = []

  while (heap.size > 0) {
    drained.push(heap.pop())
  }

  return drained
}

export interface PopEntryDrainable<K, V> {
  readonly size: number
  popEntry(): readonly [K, V]
}

export function drainEntries<K, V>(queue: PopEntryDrainable<K, V>): Array<readonly [K, V]> {
  const drained: Array<readonly [K, V]> = []

  while (queue.size > 0) {
    drained.push(queue.popEntry())
  }

  return drained
}

export const undefinedLast: Order<number | undefined> = makeOrder((self, that) => {
  if (self === undefined) {
    return that === undefined ? 0 : 1
  }

  if (that === undefined) {
    return -1
  }

  return self < that ? -1 : self > that ? 1 : 0
})
