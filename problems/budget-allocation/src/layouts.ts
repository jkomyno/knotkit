import { adjacencyListInstanceGraph, binaryGainHeap, compressedSparseRowInstanceGraph, kGainHeap } from './injectables'
import type { GainHeapFactory, InstanceGraphFactory } from './injection'

/**
 * Every heap lazy greedy is benchmarked across, keyed by the label its benchmark row carries. The keys are local
 * labels, as in `problems/mst`: the k-ary entries differ by arity, which `KHeapKind` does not encode.
 */
export const GAIN_HEAP_PRESETS: Readonly<Record<string, GainHeapFactory>> = Object.freeze({
  binary: binaryGainHeap,
  'k=2': kGainHeap(2),
  'k=4': kGainHeap(4),
  'k=8': kGainHeap(8),
})

/**
 * Every graph layout an instance is stored in, keyed by `GraphKind`. The adjacency matrix is left out: its rows span
 * every vertex, so a gain evaluation on a sparse bipartite instance would scan every customer.
 */
export const INSTANCE_GRAPH_PRESETS: Readonly<
  Record<'compressed-sparse-row' | 'adjacency-list', InstanceGraphFactory>
> = Object.freeze({
  'compressed-sparse-row': compressedSparseRowInstanceGraph,
  'adjacency-list': adjacencyListInstanceGraph,
})
