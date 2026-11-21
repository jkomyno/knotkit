import { __GRAPH_LAYOUTS, GRAPH_MAX_MATRIX_BYTES, GRAPH_MAX_VERTEX_COUNT } from 'knotkit/graph'

import { denseIntegerMinPriorityQueue, minPriorityQueue, numberOrder } from 'knotkit/heap'
import type { RoadFrontier } from './frontier-dijkstra'
import type { NetworkShape, RoadGraphLayout } from './injection'
import { isVertexCount } from './internal/validation'

/**
 * The only module in this package that names a concrete knotkit structure.
 *
 * A search takes its graph from a {@link RoadGraphLayout}, so swapping the
 * storage layout never touches a query, and the fixture tests and the
 * benchmark read the same table.
 */

/**
 * The largest vertex count one `Float64Array` weight per vertex pair covers
 * under `GRAPH_MAX_MATRIX_BYTES`: `sqrt(2 ** 28 / 8)`, which is 5,792.
 */
const MAX_WEIGHTED_MATRIX_VERTICES: number = Math.floor(
  Math.sqrt(GRAPH_MAX_MATRIX_BYTES / Float64Array.BYTES_PER_ELEMENT),
)

/** One table row: the kind, its factory from `__GRAPH_LAYOUTS`, and the two facts that bound what it holds. */
function layout(
  kind: RoadGraphLayout['kind'],
  holdsParallelEdges: boolean,
  maxWeightedVertexCount: number,
): RoadGraphLayout {
  return Object.freeze({ kind, build: __GRAPH_LAYOUTS[kind], holdsParallelEdges, maxWeightedVertexCount })
}

/**
 * Every storage layout the queries are benchmarked across, keyed by the `kind`
 * that identifies the variant in test names and benchmark rows, in
 * `GRAPH_KINDS` order.
 *
 * The table is complete: it names every layout `knotkit/graph` ships, because
 * the enum and the table must agree. Whether a given network can be held by a
 * given layout is a fact about the network, so {@link layoutsFor} filters this
 * table at the call site rather than the table dropping rows.
 */
export const ROAD_NETWORK_PRESETS: Readonly<Record<RoadGraphLayout['kind'], RoadGraphLayout>> = Object.freeze({
  'compressed-sparse-row': layout('compressed-sparse-row', true, GRAPH_MAX_VERTEX_COUNT),
  'adjacency-list': layout('adjacency-list', true, GRAPH_MAX_VERTEX_COUNT),
  'adjacency-matrix': layout('adjacency-matrix', false, MAX_WEIGHTED_MATRIX_VERTICES),
})

/**
 * The layouts that can hold a network with this shape, in
 * {@link ROAD_NETWORK_PRESETS} order. `O(3)`.
 *
 * A `vertexCount` that is not a non-negative safe integer selects no layout,
 * because every factory rejects it.
 *
 * Both published networks have repeated edges, so the matrix drops out of both
 * on storage. New York also exceeds the matrix's weighted vertex bound by more
 * than a hundredfold, so it drops out on memory as well. Rome alone would fit
 * the memory bound.
 *
 * @example
 * ```ts
 * layoutsFor({ vertexCount: 3_354, hasParallelEdges: true }) // packed rows and the list
 * layoutsFor({ vertexCount: 3_354, hasParallelEdges: false }) // also the matrix
 * ```
 */
export function layoutsFor(shape: NetworkShape): readonly RoadGraphLayout[] {
  if (!isVertexCount(shape.vertexCount)) {
    return []
  }

  return Object.values(ROAD_NETWORK_PRESETS).filter(
    ({ holdsParallelEdges, maxWeightedVertexCount }) =>
      (holdsParallelEdges || !shape.hasParallelEdges) && shape.vertexCount <= maxWeightedVertexCount,
  )
}

/** The two frontier factories used by the packed-road control. */
export const ROAD_FRONTIER_PRESETS: Readonly<Record<'generic' | 'dense-integer', RoadFrontier>> = Object.freeze({
  generic: () => minPriorityQueue<number, number>(numberOrder),
  'dense-integer': (capacity) => denseIntegerMinPriorityQueue(capacity, numberOrder),
})
