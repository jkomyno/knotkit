import { implicitWordGraph } from './implicit-word-graph'
import { adjacencyListWordGraph, adjacencyMatrixWordGraph, compressedSparseRowWordGraph } from './injectables'
import type { WordGraphFactory } from './injection'
import type { WordGraphKind } from './word-graph'

/**
 * Every representation the workloads are benchmarked across, keyed by the
 * `kind` the representation reports and ordered as `WORD_GRAPH_KINDS` orders
 * them.
 *
 * The property suite, the conformance suite, and the benchmark all iterate this
 * table through `layoutRows`, so adding a representation here is what enrolls
 * it everywhere at once. `problems/min-cut` keys its `DISJOINT_SET_PRESETS` the
 * same way.
 */
export const __WORD_GRAPH_LAYOUTS: Readonly<Record<WordGraphKind, WordGraphFactory>> = Object.freeze({
  implicit: implicitWordGraph,
  'compressed-sparse-row': compressedSparseRowWordGraph,
  'adjacency-list': adjacencyListWordGraph,
  'adjacency-matrix': adjacencyMatrixWordGraph,
})
