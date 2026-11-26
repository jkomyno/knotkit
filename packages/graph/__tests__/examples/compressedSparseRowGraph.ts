import { compressedSparseRowGraph } from 'knotkit/graph'

/** A read-only graph from an edge list; neighbor rows are contiguous typed arrays. */
export default function example(): { edgeCount: number; neighborsOf0: number[]; hasEdge: boolean[] } {
  const graph = compressedSparseRowGraph({
    vertexCount: 4,
    directed: true,
    weighted: false,
    edges: [
      [0, 1],
      [0, 2],
      [2, 3],
    ],
  })

  return {
    edgeCount: graph.edgeCount,
    neighborsOf0: Array.from(graph.neighbors(0)),
    hasEdge: [graph.hasEdge(2, 3), graph.hasEdge(3, 2)],
  }
}
