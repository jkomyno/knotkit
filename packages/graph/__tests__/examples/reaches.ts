import { compressedSparseRowGraph, reaches, transitiveClosure } from 'knotkit/graph'

/** A vertex reaches itself only along a cycle. */
export default function example(): boolean[] {
  const graph = compressedSparseRowGraph({
    vertexCount: 3,
    directed: true,
    weighted: false,
    edges: [
      [0, 1],
      [1, 0],
      [1, 2],
    ],
  })
  const closure = transitiveClosure(graph)

  return [reaches(closure, 0, 0), reaches(closure, 2, 2), reaches(closure, 0, 2)]
}
