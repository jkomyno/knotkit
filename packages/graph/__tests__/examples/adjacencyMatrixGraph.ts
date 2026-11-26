import { adjacencyMatrixGraph } from 'knotkit/graph'

/** A dense graph with O(1) edge lookups; an undirected edge answers from both ends. */
export default function example(): boolean[] {
  const friends = adjacencyMatrixGraph({
    vertexCount: 3,
    directed: false,
    weighted: false,
    edges: [
      [0, 1],
      [1, 2],
    ],
  })

  return [friends.hasEdge(1, 0), friends.hasEdge(0, 2)]
}
