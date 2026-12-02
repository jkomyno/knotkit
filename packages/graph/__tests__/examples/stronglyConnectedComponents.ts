import { compressedSparseRowGraph, stronglyConnectedComponents } from 'knotkit/graph'

export default function example(): { count: number; component: number[] } {
  const graph = compressedSparseRowGraph({
    vertexCount: 4,
    directed: true,
    weighted: false,
    edges: [
      [0, 1],
      [1, 0],
      [1, 2],
      [2, 3],
    ],
  })
  const { count, component } = stronglyConnectedComponents(graph)

  return { count, component: Array.from(component) }
}
