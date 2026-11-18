import type { Graph, ReadOnlyGraph } from '../injection'

/**
 * A frozen view of `graph` that carries the `Graph` read members and nothing
 * else.
 *
 * The `adjacency-list` layout returns a `MutableGraph`, whose `addVertex`,
 * `addEdge`, and `deleteEdge` would otherwise reach a caller through
 * `instance.graph` and change what the MST walk reads. Every member delegates
 * to the injected graph, so the view answers exactly what the layout answers and
 * a solver's cost still depends on the layout behind it.
 */
export function readOnlyGraph(graph: Graph): ReadOnlyGraph {
  return Object.freeze({
    kind: graph.kind,
    directed: graph.directed,
    weighted: graph.weighted,
    parallelEdges: graph.parallelEdges,
    selfLoops: graph.selfLoops,
    vertexCount: graph.vertexCount,
    edgeCount: graph.edgeCount,
    forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void) =>
      graph.forEachNeighbor(vertex, visit),
    forEachPredecessor: (vertex: number, visit: (predecessor: number, weight: number) => void) =>
      graph.forEachPredecessor(vertex, visit),
    hasEdge: (from: number, to: number) => graph.hasEdge(from, to),
    outDegree: (vertex: number) => graph.outDegree(vertex),
    inDegree: (vertex: number) => graph.inDegree(vertex),
    neighbors: (vertex: number) => graph.neighbors(vertex),
    edges: () => graph.edges(),
  })
}
