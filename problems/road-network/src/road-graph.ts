import type { Graph } from '@knotkit/graph'

import type { RoadGraphLayout } from './injection'
import type { RoadNetwork } from './road-network'

/**
 * Build `network` in `layout`: a directed, weighted graph.
 *
 * `directed` and `weighted` are not options because every network here has one
 * value for them: a road segment runs one way and its weight is physical length
 * in metres. `parallelEdges` is the layout's own fact, the one
 * {@link layoutsFor} uses to decide whether the layout can hold the network at
 * all, so a layout that cannot store a repeated edge is handed a network that
 * has none.
 *
 * Runs in the layout's own construction time, `O(n + m)` for packed rows and
 * the list.
 *
 * @throws {GraphInvalidInputError} From `@knotkit/graph`, with code
 * `SELF_LOOP` for a network built by hand with an edge from a vertex to
 * itself, `INVALID_VERTEX` for an endpoint outside the vertex count, or
 * `MAX_CAPACITY_EXCEEDED` when a layout cannot allocate the graph.
 * `PARALLEL_EDGE` is the miscall {@link layoutsFor} exists to prevent: a
 * layout with `holdsParallelEdges` false handed a network that repeats a pair.
 * {@link parseRoadNetwork} rejects a self-loop, an out-of-range endpoint, and a
 * negative weight, so a parsed network builds without throwing.
 *
 * @example
 * ```ts
 * const graph = buildRoadGraph(network, ROAD_NETWORK_PRESETS['compressed-sparse-row'])
 * dijkstra(graph, { sources: [2], target: 3 }).distance[3]
 * ```
 */
export function buildRoadGraph(network: RoadNetwork, layout: RoadGraphLayout): Graph {
  return layout.build({
    vertexCount: network.vertexCount,
    directed: true,
    weighted: true,
    parallelEdges: layout.holdsParallelEdges,
    edges: network,
  })
}
