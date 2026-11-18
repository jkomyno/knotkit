import { buildRoadGraph, layoutsFor, type RoadNetwork, ROAD_NETWORK_PRESETS } from 'src'
import { networkOf } from './helpers/networks'

/** Two parallel edges from 1 to 2, one edge back, and the isolated vertex 0. */
const NETWORK: RoadNetwork = networkOf({
  vertexTotal: 3,
  edges: [
    [1, 2, 9],
    [1, 2, 4],
    [2, 3, 6],
  ],
})

const SHAPE = { vertexCount: NETWORK.vertexCount, hasParallelEdges: true }

describe('buildRoadGraph', () => {
  it.each(layoutsFor(SHAPE))('builds a directed weighted $kind graph that keeps repeated edges', (layout) => {
    const graph = buildRoadGraph(NETWORK, layout)

    expect(graph.kind).toBe(layout.kind)
    expect(graph.directed).toBe(true)
    expect(graph.weighted).toBe(true)
    expect(graph.parallelEdges).toBe(true)
    expect(graph.vertexCount).toBe(4)
    expect(graph.edgeCount).toBe(3)
  })

  it('keeps both copies of a repeated edge, in ascending neighbor order', () => {
    const graph = buildRoadGraph(NETWORK, ROAD_NETWORK_PRESETS['compressed-sparse-row'])
    const visited: number[] = []

    graph.forEachNeighbor(1, (neighbor, weight) => visited.push(neighbor, weight))

    expect(visited).toEqual([2, 9, 2, 4])
  })

  it('leaves vertex 0 isolated, so the file labels are unchanged', () => {
    const graph = buildRoadGraph(NETWORK, ROAD_NETWORK_PRESETS['compressed-sparse-row'])

    expect(graph.outDegree(0)).toBe(0)
    expect(graph.inDegree(0)).toBe(0)
    expect(graph.hasEdge(0, 1)).toBe(false)
  })

  it('reports the graph package SELF_LOOP for a network built by hand with one', () => {
    const looped: RoadNetwork = networkOf({ vertexTotal: 2, edges: [[1, 1, 4]] })

    expect(() => buildRoadGraph(looped, ROAD_NETWORK_PRESETS['compressed-sparse-row'])).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/graph', code: 'SELF_LOOP' }),
    )
  })

  it('reports PARALLEL_EDGE when a layout that cannot hold repeated edges is handed one', () => {
    expect(() => buildRoadGraph(NETWORK, ROAD_NETWORK_PRESETS['adjacency-matrix'])).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/graph', code: 'PARALLEL_EDGE' }),
    )
  })

  it('reports PARALLEL_EDGE when a layout that cannot hold repeated edges would merge an equal-weight copy', () => {
    const repeated: RoadNetwork = networkOf({
      vertexTotal: 2,
      edges: [
        [1, 2, 7],
        [1, 2, 7],
      ],
    })

    expect(() => buildRoadGraph(repeated, ROAD_NETWORK_PRESETS['adjacency-matrix'])).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-road-network',
        _tag: 'InvalidInputError',
        code: 'PARALLEL_EDGE',
      }),
    )
  })

  it('keeps the direction of travel', () => {
    const graph = buildRoadGraph(NETWORK, ROAD_NETWORK_PRESETS['compressed-sparse-row'])

    expect(graph.hasEdge(1, 2)).toBe(true)
    expect(graph.hasEdge(2, 1)).toBe(false)
  })
})
