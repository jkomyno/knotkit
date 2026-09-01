import { type BinaryHeapKind, readInternalState } from '../binary-heap'
import { HeapInvalidInputError } from '../errors'
import type { Heap, KHeapKind } from '../k-heap'
import type { BinaryPriorityQueueKind, KPriorityQueueKind, PQEntry, PriorityQueue } from '../priority-queue'

export type CapturedHeap<A> =
  | { readonly kind: BinaryHeapKind; readonly arity: 2; readonly nodes: readonly A[] }
  | { readonly kind: KHeapKind; readonly arity: number; readonly nodes: readonly A[] }

export type CapturedPriorityQueue<K, V> =
  | {
      readonly kind: BinaryPriorityQueueKind
      readonly arity: 2
      readonly keys: readonly K[]
      readonly values: readonly V[]
    }
  | {
      readonly kind: KPriorityQueueKind
      readonly arity: number
      readonly keys: readonly K[]
      readonly values: readonly V[]
    }

/** Copy a heap's faithful internal node order for serialization. */
export function captureHeap<A>(heap: Heap<A>): CapturedHeap<A> {
  switch (heap.kind) {
    case 'binary-min':
    case 'binary-max':
      return { kind: heap.kind, arity: 2, nodes: [...readInternalState<A>(heap).nodes] }
    case 'k-min':
    case 'k-max':
      return { kind: heap.kind, arity: heap.arity, nodes: [...readInternalState<A>(heap).nodes] }
    default:
      throw new HeapInvalidInputError(
        'FOREIGN_STRUCTURE',
        'serializeHeap accepts only heaps produced by the @knotkit/heap factories',
      )
  }
}

/** Copy a priority queue into parallel key and value runs in faithful internal order. */
export function capturePriorityQueue<K, V>(queue: PriorityQueue<K, V>): CapturedPriorityQueue<K, V> {
  let arity: number
  switch (queue.kind) {
    case 'binary-priority-queue-min':
    case 'binary-priority-queue-max':
      arity = 2
      break
    case 'k-priority-queue-min':
    case 'k-priority-queue-max':
      arity = queue.arity
      break
    default:
      throw new HeapInvalidInputError(
        'FOREIGN_STRUCTURE',
        'serializePriorityQueue accepts only priority queues produced by the @knotkit/heap factories',
      )
  }

  const entries = readInternalState<PQEntry<K, V>>(queue).nodes
  const keys: K[] = []
  const values: V[] = []
  for (let index = 0; index < entries.length; index += 1) {
    keys.push(entries[index].key)
    values.push(entries[index].value)
  }

  return queue.kind === 'binary-priority-queue-min' || queue.kind === 'binary-priority-queue-max'
    ? { kind: queue.kind, arity: 2, keys, values }
    : { kind: queue.kind, arity, keys, values }
}
