import { describe, expect, it } from 'vitest'
import { adjacencyListGraph, compressedSparseRowGraph, dijkstra, path } from 'src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe('dijkstra', () => {
  it.each(factories)('solves Network Delay Time with 1-based vertices on %s', (_, create) => {
    // times = [[2,1,1],[2,3,1],[3,4,1]], n = 4, k = 2: vertex 0 stays isolated.
    const graph = create({
      vertexCount: 5,
      directed: true,
      weighted: true,
      edges: [
        [2, 1, 1],
        [2, 3, 1],
        [3, 4, 1],
      ],
    })
    const result = dijkstra(graph, { sources: [2] })

    expect(result.distance).toStrictEqual(Float64Array.of(Infinity, 1, 0, 1, 2))
    expect(path(result, 4)).toStrictEqual(Int32Array.of(2, 3, 4))
    expect(path(result, 0)).toBeUndefined()
  })

  it('prefers a cheaper route with more hops', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 4,
      directed: false,
      weighted: true,
      edges: [
        [0, 3, 10],
        [0, 1, 1],
        [1, 2, 1],
        [2, 3, 1],
      ],
    })
    const result = dijkstra(graph, { sources: [0] })

    expect(result.distance[3]).toBe(3)
    expect(path(result, 3)).toStrictEqual(Int32Array.of(0, 1, 2, 3))
  })

  it('walks with cost in place of the stored weight', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 1],
        [1, 2],
        [0, 2],
      ],
    })
    const result = dijkstra(graph, { sources: [0], cost: (from, to) => (from === 0 && to === 2 ? 5 : 1) })
    expect(result.distance).toStrictEqual(Float64Array.of(0, 1, 2))
  })

  it('keeps only settled distances when it stops at the target', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 4,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 1],
        [0, 2, 5],
        [1, 3, 1],
      ],
    })
    const result = dijkstra(graph, { sources: [0], target: 1 })

    expect(result.distance).toStrictEqual(Float64Array.of(0, 1, Infinity, Infinity))
    expect(result.parent).toStrictEqual(Int32Array.of(-1, 0, -1, -1))
  })

  it('starts from several sources', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 4,
      directed: false,
      weighted: true,
      edges: [
        [0, 1, 4],
        [1, 2, 4],
        [2, 3, 1],
      ],
    })
    expect(dijkstra(graph, { sources: [0, 3] }).distance).toStrictEqual(Float64Array.of(0, 4, 1, 0))
  })

  it('rejects a negative or non-numeric cost', () => {
    const graph = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: true, edges: [[0, 1, -1]] })
    expect(captureError(() => dijkstra(graph, { sources: [0] }))).toEqual(invalidInput('NEGATIVE_WEIGHT'))
    expect(captureError(() => dijkstra(graph, { sources: [0], cost: () => Number.NaN }))).toEqual(
      invalidInput('INVALID_WEIGHT'),
    )
    expect(dijkstra(graph, { sources: [0], cost: () => 2 }).distance[1]).toBe(2)
  })

  it('fails when a cost callback mutates the graph it walks', () => {
    const graph = adjacencyListGraph({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 1],
        [1, 2],
      ],
    })
    const mutate = (): number => {
      graph.addEdge(2, 0)
      return 1
    }
    expect(captureError(() => dijkstra(graph, { sources: [0], cost: mutate }))).toEqual(
      invalidInput('MODIFIED_DURING_ITERATION'),
    )
  })
})
