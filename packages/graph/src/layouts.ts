import { adjacencyListGraph } from './adjacency-list-graph'
import { adjacencyMatrixGraph } from './adjacency-matrix-graph'
import { compressedSparseRowGraph } from './compressed-sparse-row-graph'
import type { GraphFactory, GraphKind } from './graph'

/**
 * Every storage layout this package constructs, keyed by the `kind` it
 * reports, in `GRAPH_KINDS` order.
 *
 * Exported so a caller, a test, or a benchmark can sweep every layout without
 * naming one, and so a graph converts with
 * `GRAPH_LAYOUTS[kind]({ ...flags, edges: graph.edges() })`. The
 * `adjacency-matrix` row rejects `parallelEdges: true`, so a sweep over a
 * multigraph skips it.
 */
export const GRAPH_LAYOUTS: Readonly<Record<GraphKind, GraphFactory>> = Object.freeze({
  'compressed-sparse-row': compressedSparseRowGraph,
  'adjacency-list': adjacencyListGraph,
  'adjacency-matrix': adjacencyMatrixGraph,
})
