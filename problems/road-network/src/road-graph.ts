import type { Graph } from '@knotkit/graph'

import type { RoadGraphLayout } from './injection'
import { assertEdgesKept } from './internal/validation'
import type { RoadNetwork } from './road-network'

/**
 * Build `network` in `layout`: a directed, weighted graph.
 *
 * `directed` and `weighted` are not options because every network here has one
 * value for them: a road segment runs one way and its weight is its length in
 * the file's units. `parallelEdges` is the layout's own fact, the one
 * {@link layoutsFor} uses to decide whether the layout can hold the network at
 * all, so a layout that cannot store a repeated edge is handed a network that
 * has none.
 *
 * A layout with `holdsParallelEdges` false merges a repeated pair of equal
 * weight without complaint, so this compares the built edge count against the
 * network's and reports the loss rather than returning a graph with a road
 * missing.
 *
 * Runs in the layout's own construction time, `O(n + m)` for packed rows and
 * the list.
 *
 * {@link parseRoadNetwork} rejects a self-loop, an out-of-range endpoint, and a
 * negative weight, so a parsed network built in a layout {@link layoutsFor}
 * selected for it builds without throwing. Both `PARALLEL_EDGE` codes below
 * are the miscall {@link layoutsFor} exists to prevent: a layout with
 * `holdsParallelEdges` false handed a network that repeats a pair.
 *
 * @throws {GraphInvalidInputError} From `@knotkit/graph`, with code
 * `SELF_LOOP` for a network built by hand with an edge from a vertex to
 * itself, `INVALID_VERTEX` for an endpoint outside the vertex count,
 * `MAX_CAPACITY_EXCEEDED` when a layout cannot allocate the graph, or
 * `PARALLEL_EDGE` when a layout that cannot hold repeated edges is handed a
 * pair repeated at two different weights.
 * @throws {RoadNetworkInvalidInputError} With code `PARALLEL_EDGE` when such a
 * layout is handed a pair repeated at one weight, which it would otherwise
 * merge into a single edge.
 *
 * @example
 * ```ts
 * const graph = buildRoadGraph(network, ROAD_NETWORK_PRESETS['compressed-sparse-row'])
 * dijkstra(graph, { sources: [2], target: 3 }).distance[3]
 * ```
 */
export function buildRoadGraph(network: RoadNetwork, layout: RoadGraphLayout): Graph {
  const graph = layout.build({
    vertexCount: network.vertexCount,
    directed: true,
    weighted: true,
    parallelEdges: layout.holdsParallelEdges,
    edges: network,
  })

  if (!layout.holdsParallelEdges) {
    assertEdgesKept(graph.edgeCount, network.sources.length, layout.kind)
  }

  return graph
}
