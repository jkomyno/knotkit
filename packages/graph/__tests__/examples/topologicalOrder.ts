import { compressedSparseRowGraph, topologicalOrder } from 'knotkit/graph'

/** Order courses after their prerequisites; each edge runs prerequisite -> course. */
export default function example(): number[] | null {
  const courses = compressedSparseRowGraph({
    vertexCount: 4,
    directed: true,
    weighted: false,
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ],
  })
  const result = topologicalOrder(courses)

  return result.acyclic ? Array.from(result.order) : null
}
