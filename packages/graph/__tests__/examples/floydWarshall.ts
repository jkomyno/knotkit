import { compressedSparseRowGraph, floydWarshall } from 'knotkit/graph'

/** Every pairwise distance as a row-major n x n matrix; `Infinity` (shown as `null`) is unreachable. */
export default function example(): (number | null)[] | null {
  const graph = compressedSparseRowGraph({
    vertexCount: 3,
    directed: true,
    weighted: true,
    edges: [
      [0, 1, 4],
      [1, 2, 1],
      [0, 2, 7],
    ],
  })
  const result = floydWarshall(graph)

  return result.negativeCycle ? null : Array.from(result.distance, (value) => (value === Infinity ? null : value))
}
