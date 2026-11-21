import {
  type DenseIntegerPriorityQueueFactory,
  type DenseIntegerPriorityQueueKind,
  denseIntegerMinPriorityQueue,
} from './dense-integer-priority-queue'
import { type BinaryHeapFactory, type BinaryHeapKind, maxBinaryHeap, minBinaryHeap } from './binary-heap'
import { type KHeapFactory, type KHeapKind, maxKHeap, minKHeap } from './k-heap'
import {
  type BinaryPriorityQueueFactory,
  type BinaryPriorityQueueKind,
  type KPriorityQueueFactory,
  type KPriorityQueueKind,
  maxKPriorityQueue,
  maxPriorityQueue,
  minKPriorityQueue,
  minPriorityQueue,
} from './priority-queue'

/**
 * Every binary heap, keyed by the `kind` a heap built from it reports.
 *
 * Iterate this table instead of naming factories one by one: a property
 * sweep, a benchmark, or a caller comparing directions covers every entry, and
 * a direction added to `BINARY_HEAP_KINDS` fails to typecheck until it
 * is enrolled here too.
 */
export const __BINARY_HEAP_LAYOUTS: Readonly<Record<BinaryHeapKind, BinaryHeapFactory>> = Object.freeze({
  'binary-min': minBinaryHeap,
  'binary-max': maxBinaryHeap,
})

/**
 * Every k-ary heap, keyed by `kind`. Its factories take the arity first, so
 * this table stays separate from {@link __BINARY_HEAP_LAYOUTS} rather than
 * widening both to a signature that fits neither call site.
 */
export const __K_HEAP_LAYOUTS: Readonly<Record<KHeapKind, KHeapFactory>> = Object.freeze({
  'k-min': minKHeap,
  'k-max': maxKHeap,
})

/** Every binary indexed priority queue, keyed by `kind`. */
export const __BINARY_PRIORITY_QUEUE_LAYOUTS: Readonly<Record<BinaryPriorityQueueKind, BinaryPriorityQueueFactory>> =
  Object.freeze({
    'binary-priority-queue-min': minPriorityQueue,
    'binary-priority-queue-max': maxPriorityQueue,
  })

/** Every k-ary indexed priority queue, keyed by `kind`. Arity-first, like {@link __K_HEAP_LAYOUTS}. */
export const __K_PRIORITY_QUEUE_LAYOUTS: Readonly<Record<KPriorityQueueKind, KPriorityQueueFactory>> = Object.freeze({
  'k-priority-queue-min': minKPriorityQueue,
  'k-priority-queue-max': maxKPriorityQueue,
})

/** Every priority queue whose value indexes a preallocated dense domain. */
export const __DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS: Readonly<
  Record<DenseIntegerPriorityQueueKind, DenseIntegerPriorityQueueFactory>
> = Object.freeze({ 'dense-integer-priority-queue-min': denseIntegerMinPriorityQueue })
