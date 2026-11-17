import { adjacencyListGraph, adjacencyMatrixGraph, compressedSparseRowGraph, type GraphKind } from '@knotkit/graph'
import type { DistanceGraphFactory } from './injection'

/**
 * The only module in this package that names a concrete knotkit structure.
 * {@link metricTspInstance} takes its graph as a {@link DistanceGraphFactory}
 * parameter, so swapping a storage layout never touches an algorithm body.
 *
 * The entries are `@knotkit/graph`'s own factories rather than adapters: the
 * problem builds a `GraphOptions` record, which is exactly what every entry of
 * `GRAPH_LAYOUTS` accepts. A second name per layout would duplicate that table
 * without changing a call.
 */

/**
 * Every storage layout the MST walk is benchmarked across, keyed by the `kind`
 * the constructed graph reports.
 *
 * The conformance sweep, the property suite, and the benchmark all iterate this
 * table rather than each maintaining its own list, so adding a layout to
 * `@knotkit/graph` is what enrolls it here. Keys match `GraphKind` exactly, so
 * a benchmark row and `instance.graph.kind` read the same.
 */
export const METRIC_TSP_GRAPH_PRESETS: Readonly<Record<GraphKind, DistanceGraphFactory>> = Object.freeze({
  'compressed-sparse-row': compressedSparseRowGraph,
  'adjacency-list': adjacencyListGraph,
  'adjacency-matrix': adjacencyMatrixGraph,
})
