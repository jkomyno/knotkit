import { describe, expect, it } from 'vitest'
import { compressedSparseRowGraph, topologicalOrder } from 'src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe('topologicalOrder', () => {
  it.each(factories)('orders Course Schedule II prerequisites on %s', (_, create) => {
    // prerequisites [course, before]: [[1,0],[2,0],[3,1],[3,2]], so each edge runs before -> course.
    const prerequisites = [
      [1, 0],
      [2, 0],
      [3, 1],
      [3, 2],
    ] as const
    const edges = prerequisites.map(([course, before]) => [before, course] as const)
    expect(topologicalOrder(create({ vertexCount: 4, directed: true, weighted: false, edges }))).toStrictEqual({
      acyclic: true,
      order: Int32Array.of(0, 1, 2, 3),
    })

    const cyclic = topologicalOrder(
      create({ vertexCount: 4, directed: true, weighted: false, edges: [...edges, [3, 0]] }),
    )
    // The walk from 0 goes 0 -> 1 -> 3 and closes on 3 -> 0.
    expect(cyclic).toStrictEqual({ acyclic: false, cycle: Int32Array.of(0, 1, 3) })
  })

  it('reports a self-loop as a cycle of one vertex', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 2,
      directed: true,
      weighted: false,
      selfLoops: true,
      edges: [
        [0, 1],
        [1, 1],
      ],
    })
    expect(topologicalOrder(graph)).toStrictEqual({ acyclic: false, cycle: Int32Array.of(1) })
  })

  it('finds a cycle that the smallest remaining vertex does not lead to', () => {
    // Vertex 0 waits on 2, so Kahn's algorithm leaves it behind, but it has no edges out and leads to no cycle.
    const graph = compressedSparseRowGraph({
      vertexCount: 4,
      directed: true,
      weighted: false,
      edges: [
        [2, 0],
        [2, 3],
        [3, 2],
      ],
    })
    expect(topologicalOrder(graph)).toStrictEqual({ acyclic: false, cycle: Int32Array.of(2, 3) })
  })

  it('returns only the cycle, not the path that led into it', () => {
    // 4 <-> 5 holds vertex 0 back, and the walk from 0 runs 0 -> 1 -> 2 before closing 2 <-> 3.
    const graph = compressedSparseRowGraph({
      vertexCount: 6,
      directed: true,
      weighted: false,
      edges: [
        [4, 5],
        [5, 4],
        [5, 0],
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 2],
      ],
    })
    expect(topologicalOrder(graph)).toStrictEqual({ acyclic: false, cycle: Int32Array.of(2, 3) })
  })

  it('orders an empty graph and isolated vertices', () => {
    expect(
      topologicalOrder(compressedSparseRowGraph({ vertexCount: 0, directed: true, weighted: false })),
    ).toStrictEqual({
      acyclic: true,
      order: new Int32Array(0),
    })
    expect(
      topologicalOrder(compressedSparseRowGraph({ vertexCount: 3, directed: true, weighted: false })),
    ).toStrictEqual({
      acyclic: true,
      order: Int32Array.of(0, 1, 2),
    })
  })

  it('rejects an undirected graph', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: false, weighted: false })
    expect(captureError(() => topologicalOrder(graph))).toEqual(invalidInput('DIRECTED_GRAPH_REQUIRED'))
  })
})
