import { describe, expect, it } from 'bun:test'
import { PRIORITY_QUEUE_PRESETS, binaryPriorityQueue, kPriorityQueue, prim } from 'src'
import {
  SQUARE_EDGES,
  SQUARE_MST_EDGES,
  fixtureGraph,
  graphOf,
  hasConsistentWeight,
  isSpanningTree,
  treeEdges,
} from './helpers/graphs'

const presets = Object.entries(PRIORITY_QUEUE_PRESETS)

describe.each(presets)('prim over the %s priority queue', (_label, priorityQueue) => {
  it('reproduces the vendored expected weight for input_random_1_10', () => {
    expect(prim(fixtureGraph('input_random_1_10.txt'), { priorityQueue }).weight).toBe(-7430)
  })

  it('finds the unique minimum spanning tree of the square fixture', () => {
    const result = prim(graphOf(4, SQUARE_EDGES), { priorityQueue })

    expect(result.weight).toBe(6)
    expect(treeEdges(result)).toEqual<unknown>(SQUARE_MST_EDGES)
  })

  it('sums all-negative weights without short-circuiting on the sign', () => {
    const result = prim(
      graphOf(4, [
        [1, 2, -5],
        [2, 3, -3],
        [3, 4, -1],
        [1, 4, -2],
      ]),
      { priorityQueue },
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
    const result = prim(graph, { priorityQueue })

    expect(result.weight).toBe(28)
    expect(isSpanningTree(graph, result)).toBe(true)
  })

  it('ignores a self-loop entirely', () => {
    const withLoop = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
      [2, 2, -100],
    ])
    const withoutLoop = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
    ])

    expect(prim(withLoop, { priorityQueue }).weight).toBe(prim(withoutLoop, { priorityQueue }).weight)
  })

  it('takes only the lighter of two parallel edges', () => {
    const result = prim(
      graphOf(2, [
        [1, 2, 9],
        [1, 2, 3],
      ]),
      { priorityQueue },
    )

    expect(result.weight).toBe(3)
  })

  it('throws DISCONNECTED_GRAPH for a two-component graph', () => {
    expect(() =>
      prim(
        graphOf(4, [
          [1, 2, 1],
          [3, 4, 1],
        ]),
        { priorityQueue },
      ),
    ).toThrowError(expect.objectContaining({ _tag: 'InvalidInputError', code: 'DISCONNECTED_GRAPH' }))
  })

  it('throws EMPTY_GRAPH for a graph with no vertices', () => {
    expect(() => prim(graphOf(0, []), { priorityQueue })).toThrowError(expect.objectContaining({ code: 'EMPTY_GRAPH' }))
  })

  it('returns a weightless single-vertex tree', () => {
    const result = prim(graphOf(1, []), { priorityQueue })

    expect(result.weight).toBe(0)
    expect([...result.parents]).toEqual([-1])
  })

  it('returns parents describing a spanning tree with a consistent total', () => {
    const graph = fixtureGraph('input_random_1_10.txt')
    const result = prim(graph, { priorityQueue })

    expect(isSpanningTree(graph, result)).toBe(true)
    expect(hasConsistentWeight(graph, result)).toBe(true)
  })
})

describe('prim across priority-queue layouts', () => {
  it('agrees on weight and edge multiset between the binary and k-ary layouts', () => {
    const graph = fixtureGraph('input_random_1_10.txt')
    const binary = prim(graph, { priorityQueue: binaryPriorityQueue })

    for (const k of [2, 4, 8]) {
      const kAry = prim(graph, { priorityQueue: kPriorityQueue(k) })

      expect(kAry.weight).toBe(binary.weight)
      expect(treeEdges(kAry)).toEqual(treeEdges(binary))
    }
  })
})
