import { describe, expect, it } from 'bun:test'
import { type BoruvkaStats, boruvka, randomGraph } from 'src'
import { splitmix32 } from 'knotkit/prng'
import { SQUARE_EDGES, SQUARE_MST_EDGES, fixtureGraph, graphOf, isSpanningTree, treeEdges } from './helpers/graphs'

describe('boruvka', () => {
  it('reproduces the vendored expected weight for input_random_1_10', () => {
    expect(boruvka(fixtureGraph('input_random_1_10.txt')).weight).toBe(-7430)
  })

  it('finds the unique minimum spanning tree of the square fixture', () => {
    const result = boruvka(graphOf(4, SQUARE_EDGES))

    expect(result.weight).toBe(6)
    expect(treeEdges(result)).toEqual<unknown>(SQUARE_MST_EDGES)
  })

  it('returns some spanning tree when every weight ties', () => {
    const graph = graphOf(5, [
      [1, 2, 7],
      [2, 3, 7],
      [3, 4, 7],
      [4, 5, 7],
      [5, 1, 7],
      [1, 3, 7],
    ])
    const result = boruvka(graph)

    expect(result.weight).toBe(28)
    expect(isSpanningTree(graph, result)).toBe(true)
  })

  it('ignores self-loops and the heavier of two parallel edges', () => {
    const graph = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
      [2, 2, -100],
      [1, 2, 1],
    ])

    expect(boruvka(graph).weight).toBe(6)
  })

  it('throws DISCONNECTED_GRAPH for a two-component graph', () => {
    expect(() =>
      boruvka(
        graphOf(4, [
          [1, 2, 1],
          [3, 4, 1],
        ]),
      ),
    ).toThrowError(expect.objectContaining({ code: 'DISCONNECTED_GRAPH' }))
  })

  it('throws EMPTY_GRAPH for a graph with no vertices', () => {
    expect(() => boruvka(graphOf(0, []))).toThrowError(expect.objectContaining({ code: 'EMPTY_GRAPH' }))
  })

  it('returns a weightless single-vertex tree', () => {
    expect(boruvka(graphOf(1, [])).weight).toBe(0)
  })

  it('reports at most log2(n) phases and two comparisons per edge per phase', () => {
    const graph = randomGraph(4096, 16_384, splitmix32(7))

    let stats: BoruvkaStats | undefined

    boruvka(graph, { onStats: (reported) => (stats = reported) })

    expect(stats!.phases).toBeLessThanOrEqual(12)
    expect(stats!.comparisons).toBeLessThanOrEqual(2 * graph.edgeCount * stats!.phases)
  })
})
