import { compressedSparseRowGraph, dijkstra } from 'knotkit/graph'

/** Least total weight from vertex 0: the two-hop route through 1 beats the direct edge. */
export default function example(): number[] {
  const network = compressedSparseRowGraph({
    vertexCount: 3,
    directed: true,
    weighted: true,
    edges: [
      [0, 1, 1],
      [1, 2, 1],
      [0, 2, 5],
    ],
  })

  return Array.from(dijkstra(network, { sources: [0] }).distance)
}
