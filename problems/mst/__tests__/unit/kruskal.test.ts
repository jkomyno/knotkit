import { DISJOINT_SET_PRESETS, type DisjointSetFactory, binaryPriorityQueue, kruskal, prim } from 'src'
import {
  SQUARE_EDGES,
  SQUARE_MST_EDGES,
  fixtureGraph,
  graphOf,
  hasConsistentWeight,
  isSpanningTree,
  treeEdges,
} from './helpers/graphs'

const presets = Object.entries(DISJOINT_SET_PRESETS)

describe.each(presets)('kruskal over the %s disjoint set', (_label, disjointSet) => {
  it('reproduces the vendored expected weight for input_random_1_10', () => {
    expect(kruskal(fixtureGraph('input_random_1_10.txt'), { disjointSet }).weight).toBe(-7430)
  })

  it('finds the unique minimum spanning tree of the square fixture', () => {
    const result = kruskal(graphOf(4, SQUARE_EDGES), { disjointSet })

    expect(result.weight).toBe(6)
    expect(treeEdges(result)).toEqual(SQUARE_MST_EDGES)
  })

  it('accepts the lightest negative edges first', () => {
    const result = kruskal(
      graphOf(4, [
        [1, 2, -5],
        [2, 3, -3],
        [3, 4, -1],
        [1, 4, -2],
      ]),
      { disjointSet },
    )

    expect(result.weight).toBe(-10)
    expect(treeEdges(result)).toEqual([
      [0, 1],
      [0, 3],
      [1, 2],
    ])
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
    const result = kruskal(graph, { disjointSet })

    expect(result.weight).toBe(28)
    expect(isSpanningTree(graph, result)).toBe(true)
  })

  it('rejects a self-loop through unite rather than a dedup pass', () => {
    const withLoop = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
      [2, 2, -100],
    ])
    const withoutLoop = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
    ])

    expect(kruskal(withLoop, { disjointSet }).weight).toBe(kruskal(withoutLoop, { disjointSet }).weight)
  })

  it('rejects the heavier of two parallel edges', () => {
    expect(
      kruskal(
        graphOf(2, [
          [1, 2, 9],
          [1, 2, 3],
        ]),
        { disjointSet },
      ).weight,
    ).toBe(3)
  })

  it('throws DISCONNECTED_GRAPH after exhausting the edge list of a two-component graph', () => {
    expect(() =>
      kruskal(
        graphOf(4, [
          [1, 2, 1],
          [3, 4, 1],
        ]),
        { disjointSet },
      ),
    ).toThrowError(expect.objectContaining({ _tag: 'InvalidInputError', code: 'DISCONNECTED_GRAPH' }))
  })

  it('throws EMPTY_GRAPH for a graph with no vertices', () => {
    expect(() => kruskal(graphOf(0, []), { disjointSet })).toThrowError(
      expect.objectContaining({ code: 'EMPTY_GRAPH' }),
    )
  })

  it('returns a weightless single-vertex tree', () => {
    const result = kruskal(graphOf(1, []), { disjointSet })

    expect(result.weight).toBe(0)
    expect([...result.parents]).toEqual([-1])
  })

  it('returns parents describing a spanning tree with a consistent total', () => {
    const graph = fixtureGraph('input_random_1_10.txt')
    const result = kruskal(graph, { disjointSet })

    expect(isSpanningTree(graph, result)).toBe(true)
    expect(hasConsistentWeight(graph, result)).toBe(true)
  })
})

describe('kruskal across disjoint-set layouts', () => {
  it('agrees on weight and edge multiset across all three layouts', () => {
    const graph = fixtureGraph('input_random_1_10.txt')
    const results = presets.map(([, disjointSet]) => kruskal(graph, { disjointSet }))

    for (const result of results) {
      expect(result.weight).toBe(results[0].weight)
      expect(treeEdges(result)).toEqual(treeEdges(results[0]))
    }
  })

  it('agrees on weight with Prim on the same graph', () => {
    const graph = fixtureGraph('input_random_1_10.txt')

    for (const [, disjointSet] of presets) {
      expect(kruskal(graph, { disjointSet }).weight).toBe(prim(graph, { priorityQueue: binaryPriorityQueue }).weight)
    }
  })

  it('stops uniting once the tree is complete instead of draining the edge list', () => {
    // A 4-vertex graph whose three lightest edges already span it, followed by
    // heavier edges that a full drain would still hand to `unite`.
    const graph = graphOf(4, [
      [1, 2, 1],
      [2, 3, 2],
      [3, 4, 3],
      [1, 3, 50],
      [1, 4, 60],
      [2, 4, 70],
    ])
    let uniteCalls = 0

    const counting: DisjointSetFactory = (vertexCount) => {
      const set = DISJOINT_SET_PRESETS.indexed(vertexCount)

      return {
        ...set,
        get size() {
          return set.size
        },
        get setCount() {
          return set.setCount
        },
        unite: (x, y) => {
          uniteCalls += 1
          return set.unite(x, y)
        },
      }
    }

    expect(kruskal(graph, { disjointSet: counting }).weight).toBe(6)
    expect(uniteCalls).toBe(3)
  })
})
