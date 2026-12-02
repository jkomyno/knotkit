import { compressedSparseRowGraph, reaches, transitiveClosure } from 'knotkit/graph'

/** Which tasks task 0 depends on, directly or through another task. */
export default function example(): boolean[] {
  const dependencies = compressedSparseRowGraph({
    vertexCount: 4,
    directed: true,
    weighted: false,
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
    ],
  })
  const closure = transitiveClosure(dependencies)

  return [0, 1, 2, 3].map((task) => reaches(closure, 0, task))
}
