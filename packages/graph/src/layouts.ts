import { adjacencyListGraph } from './adjacency-list-graph'
import { adjacencyMatrixGraph } from './adjacency-matrix-graph'
import { compressedSparseRowGraph } from './compressed-sparse-row-graph'
import type { Graph, GraphKind, GraphOptions } from './graph'

/**
 * Every storage layout this package constructs, keyed by the `kind` it
 * reports, in `GRAPH_KINDS` order.
 *
 * Exported so a caller, a test, or a benchmark can sweep every layout without
 * naming one, and so a graph converts with
 * `__GRAPH_LAYOUTS[kind]({ vertexCount, ...flags, edges: graph.edges() })`. Each
 * row keeps its factory's return type, so `__GRAPH_LAYOUTS['adjacency-list']`
 * returns a `MutableGraph`. The `adjacency-matrix` row rejects
 * `parallelEdges: true`, so a sweep over a multigraph skips it.
 */
export const __GRAPH_LAYOUTS: {
  readonly [Kind in GraphKind]: (options: GraphOptions) => Extract<Graph, { readonly kind: Kind }>
} = Object.freeze({
  'compressed-sparse-row': compressedSparseRowGraph,
  'adjacency-list': adjacencyListGraph,
  'adjacency-matrix': adjacencyMatrixGraph,
})
