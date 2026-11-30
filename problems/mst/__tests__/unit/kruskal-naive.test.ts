import { describe, expect, it } from 'bun:test'
import { kruskalNaive } from 'src'
import {
  SQUARE_EDGES,
  SQUARE_MST_EDGES,
  fixtureGraph,
  graphOf,
  hasConsistentWeight,
  isSpanningTree,
  treeEdges,
} from './helpers/graphs'

describe('kruskalNaive', () => {
  it('reproduces the vendored expected weight for input_random_1_10', () => {
    expect(kruskalNaive(fixtureGraph('input_random_1_10.txt')).weight).toBe(-7430)
  })

  it('finds the same unique minimum spanning tree as the injected solvers', () => {
    const result = kruskalNaive(graphOf(4, SQUARE_EDGES))

    expect(result.weight).toBe(6)
    expect(treeEdges(result)).toEqual<unknown>(SQUARE_MST_EDGES)
  })

  it('skips self-loops without consulting its connectivity search', () => {
    const withLoop = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
      [2, 2, -100],
    ])

    expect(kruskalNaive(withLoop).weight).toBe(9)
  })

  it('throws DISCONNECTED_GRAPH for a two-component graph', () => {
    expect(() =>
      kruskalNaive(
        graphOf(4, [
          [1, 2, 1],
          [3, 4, 1],
        ]),
      ),
    ).toThrowError(expect.objectContaining({ code: 'DISCONNECTED_GRAPH' }))
  })

  it('throws EMPTY_GRAPH for a graph with no vertices', () => {
    expect(() => kruskalNaive(graphOf(0, []))).toThrowError(expect.objectContaining({ code: 'EMPTY_GRAPH' }))
  })

  it('returns a weightless single-vertex tree', () => {
    expect(kruskalNaive(graphOf(1, [])).weight).toBe(0)
  })

  it('returns parents describing a spanning tree with a consistent total', () => {
    const graph = fixtureGraph('input_random_1_10.txt')
    const result = kruskalNaive(graph)

    expect(isSpanningTree(graph, result)).toBe(true)
    expect(hasConsistentWeight(graph, result)).toBe(true)
  })
})
