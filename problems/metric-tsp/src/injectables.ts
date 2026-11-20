import { __GRAPH_LAYOUTS, type GraphKind } from 'knotkit/graph'
import type { DistanceGraphFactory } from './injection'

/**
 * The only module in this package that names a concrete knotkit structure.
 * {@link metricTspInstance} takes its graph as a {@link DistanceGraphFactory}
 * parameter, so swapping a storage layout never touches an algorithm body.
 */

/**
 * Every storage layout the MST walk is benchmarked across, keyed by the `kind`
 * the constructed graph reports.
 *
 * This is `knotkit/graph`'s own `__GRAPH_LAYOUTS` record, not a copy of it: the
 * problem builds a `GraphOptions` record, which is exactly what every entry
 * accepts, so a second table would only duplicate it. The conformance sweep,
 * the property suite, and the benchmark all iterate this table, so a layout
 * added to `knotkit/graph` is enrolled here without an edit. Keys match
 * `GraphKind` exactly, so a benchmark row and `instance.graph.kind` read the
 * same.
 */
export const METRIC_TSP_GRAPH_PRESETS: Readonly<Record<GraphKind, DistanceGraphFactory>> = __GRAPH_LAYOUTS
