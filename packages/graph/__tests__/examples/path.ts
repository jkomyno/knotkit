import { compressedSparseRowGraph, dijkstra, path } from 'knotkit/graph'

/** Recover the vertices of a shortest route from a search result's parent links. */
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

  return Array.from(path(dijkstra(network, { sources: [0] }), 2) ?? [])
}
