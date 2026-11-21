import {
  type DisjointSet,
  type DisjointSetKind,
  indexedDisjointSet,
  objectDisjointSet,
  structOfArraysDisjointSet,
} from 'knotkit/disjoint-set'
import {
  type Order,
  type PriorityQueue,
  denseIntegerMinPriorityQueue,
  minKPriorityQueue,
  minPriorityQueue,
} from 'knotkit/heap'
import type { DisjointSetFactory, PriorityQueueFactory } from './injection'

/**
 * The only module in this package that names a concrete knotkit structure.
 * Every solver takes its structure as a {@link PriorityQueueFactory} or
 * {@link DisjointSetFactory} parameter, so swapping a layout never touches an
 * algorithm body, which is the whole point of the benchmark.
 */

/** Lazily yield the dense range `0..count - 1`, for the iterable-shaped disjoint-set factories. */
function* indices(count: number): IterableIterator<number> {
  for (let index = 0; index < count; index += 1) {
    yield index
  }
}

/** Prim over a binary min priority queue: `O(log n)` per pop and per decrease-key. */
export const binaryPriorityQueue: PriorityQueueFactory = (
  order: Order<number>,
  entries?: Iterable<readonly [number, number]>,
): PriorityQueue<number, number> => minPriorityQueue(order, entries)

/**
 * Prim over a k-ary min priority queue of arity `k`: a flatter tree, so
 * fewer sift-down levels but up to `k` comparisons per level. Which side of
 * that tradeoff wins for MST's access pattern is what the benchmark measures.
 *
 * Arity validation belongs to `knotkit/heap`, which throws
 * `HeapInvalidInputError` with code `INVALID_ARITY`. This wrapper does not
 * re-check it, so the failure surfaces from the owning package.
 */
export function kPriorityQueue(k: number): PriorityQueueFactory {
  return (order: Order<number>, entries?: Iterable<readonly [number, number]>): PriorityQueue<number, number> =>
    minKPriorityQueue(k, order, entries)
}

/** Kruskal over the dense typed-array disjoint set, with no element-to-index map at all. */
export const indexedDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  indexedDisjointSet(vertexCount)

/** Kruskal over the one-object-per-element disjoint set, fed the dense vertex range. */
export const objectDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  objectDisjointSet(indices(vertexCount))

/** Kruskal over the struct-of-arrays disjoint set, fed the dense vertex range. */
export const structOfArraysDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  structOfArraysDisjointSet(indices(vertexCount))

/**
 * Every priority-queue layout Prim is benchmarked across, keyed by the label
 * that identifies the variant in test names and benchmark rows.
 *
 * The conformance sweep, the property suite, and the benchmark all iterate
 * this table rather than each maintaining its own list, so adding a layout
 * here is what enrolls it everywhere at once.
 */
export const PRIORITY_QUEUE_PRESETS: Readonly<Record<string, PriorityQueueFactory>> = Object.freeze({
  binary: binaryPriorityQueue,
  'k=2': kPriorityQueue(2),
  'k=4': kPriorityQueue(4),
  'k=8': kPriorityQueue(8),
})

/** Bind the known vertex domain for the dense layout while retaining all generic presets. */
export function priorityQueuePresets(vertexCount: number): Readonly<Record<string, PriorityQueueFactory>> {
  return {
    ...PRIORITY_QUEUE_PRESETS,
    'dense-integer': (order, entries) => denseIntegerMinPriorityQueue(vertexCount, order, entries),
  }
}

/**
 * Every disjoint-set layout Kruskal is benchmarked across. Iterated exactly
 * like {@link PRIORITY_QUEUE_PRESETS}.
 *
 * The keys match `DisjointSetKind` exactly, so a benchmark row and the
 * `kind` a restored set reports read the same. {@link PRIORITY_QUEUE_PRESETS}
 * cannot do the same: its entries vary by arity, which `KPriorityQueueKind`
 * does not encode, so those keys stay local labels.
 */
export const DISJOINT_SET_PRESETS: Readonly<Record<DisjointSetKind, DisjointSetFactory>> = Object.freeze({
  indexed: indexedDisjointSetFactory,
  object: objectDisjointSetFactory,
  'struct-of-arrays': structOfArraysDisjointSetFactory,
})
