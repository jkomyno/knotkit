import { __GRAPH_LAYOUTS } from 'knotkit/graph'
import { maxBinaryHeap, maxKHeap } from 'knotkit/heap'
import type { GainHeapFactory, InstanceGraphFactory } from './injection'

/**
 * The only module in this package that names a concrete knotkit structure. The solvers take their heap as a
 * {@link GainHeapFactory} and the instance its graph as an {@link InstanceGraphFactory}.
 */

/** Lazy greedy over `knotkit/heap`'s binary max-heap. */
export const binaryGainHeap: GainHeapFactory = (order, entries) => maxBinaryHeap(order, entries)

/**
 * Lazy greedy over a k-ary max-heap: fewer levels for `replaceRoot` to sift through, more comparisons per level.
 * Arity validation belongs to `knotkit/heap`, which throws `HeapInvalidInputError` with `INVALID_ARITY`.
 */
export function kGainHeap(k: number): GainHeapFactory {
  return (order, entries) => maxKHeap(k, order, entries)
}

/** Influence edges in compressed sparse rows: one contiguous run per channel. */
export const compressedSparseRowInstanceGraph: InstanceGraphFactory = (options) =>
  __GRAPH_LAYOUTS['compressed-sparse-row'](options)

/** Influence edges in adjacency lists: one array per channel. */
export const adjacencyListInstanceGraph: InstanceGraphFactory = (options) => __GRAPH_LAYOUTS['adjacency-list'](options)
