import { describe, expect, it } from 'bun:test'
import {
  type Adjacency,
  adjacencyListGraph,
  compressedSparseRowGraph,
  dijkstra,
  type DijkstraStep,
  path,
} from '../../src'
import { captureError, factories, invalidInput } from './helpers/harness'

describe('dijkstra', () => {
  it('reports settles and relaxations in search order', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 3,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 4],
        [0, 2, 1],
        [2, 1, 2],
      ],
    })
    const trace: DijkstraStep[] = []

    dijkstra(graph, { sources: [0], trace })

    expect(trace).toStrictEqual([
      { kind: 'settle', vertex: 0, distance: 0 },
      { kind: 'relax', from: 0, to: 1, weight: 4, distance: 4, improved: true },
      { kind: 'relax', from: 0, to: 2, weight: 1, distance: 1, improved: true },
      { kind: 'settle', vertex: 2, distance: 1 },
      { kind: 'relax', from: 2, to: 1, weight: 2, distance: 3, improved: true },
      { kind: 'settle', vertex: 1, distance: 3 },
    ])
  })

  it.each(factories)('solves Network Delay Time with 1-based vertices on %s', (_, create) => {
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

  it('uses both target options and expands the first goal to reach the last', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 4,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 1],
        [0, 2, 5],
        [1, 2, 1],
        [2, 3, 1],
      ],
    })
    const expanded = new Set<number>()
    const cost = (from: number, _to: number, weight: number): number => {
      expanded.add(from)
      return weight
    }
    const result = dijkstra(graph, { sources: [0], target: 1, targets: new Set([0, 2]), cost })

    expect(result.distance).toStrictEqual(Float64Array.of(0, 1, 2, Infinity))
    expect(path(result, 2)).toStrictEqual(Int32Array.of(0, 1, 2))
    expect(expanded).toEqual(new Set([0, 1]))
  })

  it('validates each requested target before searching', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1]] })

    expect(captureError(() => dijkstra(graph, { sources: [0], targets: [1, 2] }))).toEqual(
      invalidInput('INVALID_VERTEX'),
    )
  })

  it('rejects a negative or non-numeric cost', () => {
    const graph = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: true, edges: [[0, 1, -1]] })

    expect(captureError(() => dijkstra(graph, { sources: [0] }))).toEqual(invalidInput('NEGATIVE_WEIGHT'))
    expect(captureError(() => dijkstra(graph, { sources: [0], cost: () => Number.NaN }))).toEqual(
      invalidInput('INVALID_WEIGHT'),
    )
    expect(dijkstra(graph, { sources: [0], cost: () => 2 }).distance[1]).toBe(2)
  })

  it.each(factories)('rejects a negative edge into a vertex it already settled on %s', (_, create) => {
    const graph = create({
      vertexCount: 3,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 1],
        [0, 2, 2],
        [2, 1, -5],
      ],
    })

    expect(captureError(() => dijkstra(graph, { sources: [0] }))).toEqual(invalidInput('NEGATIVE_WEIGHT'))
  })

  it('rejects a negative cost into a vertex it already settled', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 3,
      directed: true,
      weighted: true,
      edges: [
        [0, 1, 1],
        [0, 2, 2],
        [2, 1, 5],
      ],
    })
    const probe = (): unknown =>
      dijkstra(graph, { sources: [0], cost: (from, to, weight) => (from === 2 && to === 1 ? -5 : weight) })

    expect(captureError(probe)).toEqual(invalidInput('NEGATIVE_WEIGHT'))
  })

  it('rejects a weight a hand-written adjacency reports that is not a finite number', () => {
    for (const weight of ['12', null, undefined, Number.NaN, Infinity]) {
      const adjacency: Adjacency = {
        vertexCount: 2,
        directed: true,
        forEachNeighbor: (vertex, visit) => {
          if (vertex === 0) {
            visit(1, weight as unknown as number)
          }
        },
      }

      expect(captureError(() => dijkstra(adjacency, { sources: [0] }))).toEqual(invalidInput('INVALID_WEIGHT'))
    }
  })

  it('fails when a cost callback deletes the edge that reaches the target', () => {
    const graph = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1]] })
    const cost = (): number => {
      graph.deleteEdge(0, 1)
      return 2
    }

    expect(captureError(() => dijkstra(graph, { sources: [0], target: 1, cost }))).toEqual(
      invalidInput('MODIFIED_DURING_ITERATION'),
    )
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
