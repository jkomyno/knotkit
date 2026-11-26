import { breadthFirstSearch, compressedSparseRowGraph } from 'knotkit/graph'

/** Hop counts from one source; `-1` marks a vertex the search never reached. */
export default function example(): { distance: number[]; visitOrder: number[] } {
  const graph = compressedSparseRowGraph({
    vertexCount: 5,
    directed: false,
    weighted: false,
    edges: [
      [0, 1],
      [1, 2],
      [0, 3],
    ],
  })
  const { distance, visitOrder } = breadthFirstSearch(graph, { sources: [0] })

  return { distance: Array.from(distance), visitOrder: Array.from(visitOrder) }
}
