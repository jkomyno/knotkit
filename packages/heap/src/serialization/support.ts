import {
  type DenseIntegerPriorityQueue,
  denseQueueEntries,
  isDenseQueueValue,
  restoreDenseIntegerPriorityQueue,
} from '../dense-integer-priority-queue'
import type { Order } from '../order'
import type { BinaryHeapKind } from '../binary-heap'
import { readInternalState } from '../internal/state'
import { HeapInvalidInputError, HeapParseError } from '../errors'
import type { Heap, KHeapKind } from '../k-heap'
import type {
  BinaryPriorityQueue,
  BinaryPriorityQueueKind,
  KPriorityQueue,
  KPriorityQueueKind,
  PQEntry,
} from '../priority-queue'
import { HEAP_MAX_DECODE_ELEMENTS, assertSerializedPriorityQueueInvariant, preallocateArray } from './families/support'
import { parseDenseNumber } from './families/payload'

/** A heap's discriminants beside a defensive copy of its internal node order. */
export interface CapturedHeap<A> {
  readonly kind: BinaryHeapKind | KHeapKind
  /** The node fan-out: `2` for every binary layout, `heap.arity` for a k-ary one. */
  readonly arity: number
  readonly nodes: readonly A[]
}

/** A priority queue's discriminants beside parallel copies of its key and value runs. */
export interface CapturedPriorityQueue<K, V> {
  readonly kind: BinaryPriorityQueueKind | KPriorityQueueKind
  /** The node fan-out: `2` for every binary layout, `queue.arity` for a k-ary one. */
  readonly arity: number
  readonly keys: readonly K[]
  readonly values: readonly V[]
}

/** A priority queue's discriminants beside a copy of its entries as `[key, value]` pairs. */
export interface CapturedPriorityQueueEntries<K, V> {
  readonly kind: BinaryPriorityQueueKind | KPriorityQueueKind
  /** The node fan-out: `2` for every binary layout, `queue.arity` for a k-ary one. */
  readonly arity: number
  readonly entries: readonly (readonly [K, V])[]
}

/**
 * Copy a heap's faithful internal node order for serialization.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `heap`
 * carries no heap `kind` this package produces.
 */
export function captureHeap<A>(heap: Heap<A>, serializer: string): CapturedHeap<A> {
  const arity = heapArity(heap, serializer)
  const { nodes } = readInternalState<A>(heap)
  const copied = preallocateArray<A>(nodes.length)

  for (let index = 0; index < nodes.length; index += 1) {
    copied[index] = nodes[index]
  }

  return { kind: heap.kind, arity, nodes: copied }
}

/**
 * Copy a priority queue into parallel key and value runs in faithful internal
 * order.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `queue`
 * carries no priority-queue `kind` this package produces.
 */
export function capturePriorityQueue<K, V>(
  queue: BinaryPriorityQueue<K, V> | KPriorityQueue<K, V>,
  serializer: string,
): CapturedPriorityQueue<K, V> {
  const arity = priorityQueueArity(queue, serializer)
  const { nodes } = readInternalState<PQEntry<K, V>>(queue)
  const keys = preallocateArray<K>(nodes.length)
  const values = preallocateArray<V>(nodes.length)

  for (let index = 0; index < nodes.length; index += 1) {
    const { key, value } = nodes[index]

    keys[index] = key
    values[index] = value
  }

  return { kind: queue.kind, arity, keys, values }
}

/**
 * Copy a priority queue's faithful internal entry order as `[key, value]`
 * pairs, the projection the JSON payload carries.
 *
 * @throws {HeapInvalidInputError} With code `FOREIGN_STRUCTURE` when `queue`
 * carries no priority-queue `kind` this package produces.
 */
export function capturePriorityQueueEntries<K, V>(
  queue: BinaryPriorityQueue<K, V> | KPriorityQueue<K, V>,
  serializer: string,
): CapturedPriorityQueueEntries<K, V> {
  const arity = priorityQueueArity(queue, serializer)
  const { nodes } = readInternalState<PQEntry<K, V>>(queue)
  const entries = preallocateArray<[K, V]>(nodes.length)

  for (let index = 0; index < nodes.length; index += 1) {
    const { key, value } = nodes[index]

    entries[index] = [key, value]
  }

  return { kind: queue.kind, arity, entries }
}

function heapArity<A>(heap: Heap<A>, serializer: string): number {
  switch (heap.kind) {
    case 'binary-min':
    case 'binary-max':
      return 2
    case 'k-min':
    case 'k-max':
      return heap.arity
    default:
      throw foreignStructure(serializer, 'heaps')
  }
}

function priorityQueueArity<K, V>(queue: BinaryPriorityQueue<K, V> | KPriorityQueue<K, V>, serializer: string): number {
  switch (queue.kind) {
    case 'binary-priority-queue-min':
    case 'binary-priority-queue-max':
      return 2
    case 'k-priority-queue-min':
    case 'k-priority-queue-max':
      return queue.arity
    default:
      throw foreignStructure(serializer, 'priority queues')
  }
}

function foreignStructure(serializer: string, structures: string): HeapInvalidInputError {
  return new HeapInvalidInputError(
    'FOREIGN_STRUCTURE',
    `${serializer} accepts only ${structures} produced by the knotkit/heap factories`,
  )
}

export function captureDenseQueue(queue: Pick<DenseIntegerPriorityQueue, 'capacity'>): (readonly [number, number])[] {
  if (queue.capacity > HEAP_MAX_DECODE_ELEMENTS) {
    throw new HeapInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      'Dense queue capacity exceeds the heap decode budget',
    )
  }

  return Array.from(denseQueueEntries(queue))
}

export function restoreDenseQueue(
  capacity: number,
  keyOrder: Order<number>,
  entries: readonly PQEntry<unknown, unknown>[],
): DenseIntegerPriorityQueue {
  const numeric = entries.map(({ key, value }, index) => {
    const id = parseDenseNumber(value, 'INVALID_VALUE', index)

    if (!isDenseQueueValue(id, capacity)) {
      throw new HeapParseError('INVALID_VALUE', `Dense queue value at entry ${index} lies outside [0, ${capacity})`)
    }

    return { key: parseDenseNumber(key, 'INVALID_KEY', index), value: id }
  })

  assertSerializedPriorityQueueInvariant('dense-integer-priority-queue-min', 2, keyOrder, numeric)
  return restoreDenseIntegerPriorityQueue(
    capacity,
    keyOrder,
    numeric.map(({ key, value }) => [key, value]),
  )
}
