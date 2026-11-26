import { compressedSparseRowGraph, connectedComponents } from 'knotkit/graph'

/** Label every vertex with its component; vertex 4 has no edges, so it is a component of its own. */
export default function example(): { count: number; component: number[] } {
  const graph = compressedSparseRowGraph({
    vertexCount: 5,
    directed: false,
    weighted: false,
    edges: [
      [0, 1],
      [2, 3],
    ],
  })
  const { count, component } = connectedComponents(graph)

  return { count, component: Array.from(component) }
}
