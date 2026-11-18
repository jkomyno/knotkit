import { compressedSparseRowGraph, GRAPH_KINDS, type GraphEdges } from '@knotkit/graph'
import { layoutRows } from '@knotkit/testing'
import {
  type DistanceGraphFactory,
  heldKarp,
  METRIC_TSP_GRAPH_PRESETS,
  metricTspInstance,
  mstWalk,
  tourLength,
} from 'src'
import { buildInstance, LINE, SQUARE } from '../support/instances'
import { minimumSpanningTreeWeight, satisfiesTriangleInequality } from '../support/oracles'

const layouts = layoutRows(GRAPH_KINDS, METRIC_TSP_GRAPH_PRESETS)

/**
 * A factory that stores every edge at three times its weight: only a walk that
 * reads the graph can see it, while a length summed from the table cannot.
 */
const tripledWeights: DistanceGraphFactory = (options) => {
  const edges = options.edges as GraphEdges

  return compressedSparseRowGraph({
    ...options,
    edges: { sources: edges.sources, targets: edges.targets, weights: edges.weights?.map((weight) => weight * 3) },
  })
}

describe('mstWalk', () => {
  it('reports the spanning tree weight beside the walk length', () => {
    const result = mstWalk(buildInstance(SQUARE))

    expect(result.mstWeight).toBe(30)
    expect(result.length).toBe(40)
    expect(result.tour).toEqual([0, 1, 2, 3])
  })

  it('follows the tree in preorder rather than by nearest neighbor', () => {
    const instance = buildInstance(LINE)
    const result = mstWalk(instance)

    expect(result.mstWeight).toBe(100)
    expect(result.tour).toEqual([0, 1, 2, 3, 4])
    expect(result.length).toBe(200)
    expect(result.length).toBe(tourLength(instance, result.tour))
  })

  it('agrees with a Kruskal oracle on the spanning tree weight', () => {
    for (const points of [SQUARE, LINE]) {
      const instance = buildInstance(points)

      expect(mstWalk(instance).mstWeight).toBe(minimumSpanningTreeWeight(instance))
    }
  })

  it.each(layouts)('answers the same walk on the %s layout', (layout, _createGraph) => {
    const instance = buildInstance(LINE, 'euclidean', layout)
    const result = mstWalk(instance)

    expect(instance.graph.kind).toBe(layout)
    expect(result.tour).toEqual([0, 1, 2, 3, 4])
    expect(result.length).toBe(200)
    expect(result.mstWeight).toBe(100)
  })

  it('reads the tree through the injected graph rather than the distance table', () => {
    const instance = metricTspInstance({
      name: 'tripled',
      distanceKind: 'euclidean',
      points: SQUARE,
      graph: tripledWeights,
    })
    const result = mstWalk(instance)

    expect(instance.distance(0, 1)).toBe(10)
    expect(result.mstWeight).toBe(90)
    expect(result.length).toBe(40)
  })

  it('can exceed twice the optimum when rounding breaks the triangle inequality', () => {
    // Rounded EUC_2D distances: (0.4, 1) to (0.8, 0.4) is 0.72 and rounds to 1,
    // while every path between them through the other points rounds to 0.
    const instance = buildInstance([
      { x: 0.8, y: 0.8 },
      { x: 0.4, y: 0.8 },
      { x: 1, y: 0.8 },
      { x: 0.4, y: 1 },
      { x: 0.8, y: 0.4 },
    ])

    expect(satisfiesTriangleInequality(instance)).toBe(false)
    expect(heldKarp(instance).length).toBe(1)
    expect(mstWalk(instance).length).toBe(3)
  })

  it('returns the trivial walk for a one-vertex instance', () => {
    expect(mstWalk(buildInstance([{ x: 4, y: 9 }]))).toEqual({ tour: [0], length: 0, mstWeight: 0 })
  })

  it('freezes its tour', () => {
    const result = mstWalk(buildInstance(SQUARE))

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.tour)).toBe(true)
  })
})
