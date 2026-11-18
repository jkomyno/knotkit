import { baselineDijkstra, baselineGraph, type RoadNetwork, RoadNetworkInvalidInputError } from 'src'
import { distanceViolations } from '../support/optimality'
import { networkOf } from './helpers/networks'

/** The baseline's rows for a network. A case that times a search builds them once and reuses them. */
function rowsOf(network: RoadNetwork) {
  return baselineGraph(network)
}

/** Labels 1..4, with vertex 0 isolated as a parsed file leaves it. */
const NETWORK: RoadNetwork = networkOf({
  vertexTotal: 4,
  edges: [
    [1, 2, 5],
    [2, 3, 7],
    [1, 3, 20],
    [3, 4, 1],
  ],
})

describe('baselineDijkstra', () => {
  it('finds the cheapest route from one source to every vertex', () => {
    const { distance, parent } = baselineDijkstra(rowsOf(NETWORK), { sources: [1] })

    expect(Array.from(distance)).toEqual([Infinity, 0, 5, 12, 13])
    expect(Array.from(parent)).toEqual([-1, -1, 1, 2, 3])
  })

  it('starts every source at zero and keeps the cheapest one per vertex', () => {
    const { distance, parent } = baselineDijkstra(rowsOf(NETWORK), { sources: [1, 3] })

    expect(Array.from(distance)).toEqual([Infinity, 0, 5, 0, 1])
    expect(Array.from(parent)).toEqual([-1, -1, 1, -1, 3])
  })

  it('leaves every vertex unsettled past the target without a distance', () => {
    const bounded = baselineDijkstra(rowsOf(NETWORK), { sources: [1], target: 3 })
    const whole = baselineDijkstra(rowsOf(NETWORK), { sources: [1] })

    expect(Array.from(bounded.distance)).toEqual([Infinity, 0, 5, 12, Infinity])
    expect(Array.from(bounded.parent)).toEqual([-1, -1, 1, 2, -1])
    expect(bounded.distance[3]).toBe(whole.distance[3])
  })

  it('leaves an unreachable vertex at Infinity', () => {
    const island: RoadNetwork = networkOf({
      vertexTotal: 4,
      edges: [
        [1, 2, 3],
        [3, 4, 3],
      ],
    })

    expect(Array.from(baselineDijkstra(rowsOf(island), { sources: [1] }).distance)).toEqual([
      Infinity,
      0,
      3,
      Infinity,
      Infinity,
    ])
  })

  it('keeps the cheaper copy of a repeated edge', () => {
    const repeated: RoadNetwork = networkOf({
      vertexTotal: 2,
      edges: [
        [1, 2, 9],
        [1, 2, 4],
      ],
    })

    expect(baselineDijkstra(rowsOf(repeated), { sources: [1] }).distance[2]).toBe(4)
  })

  it('answers with distances and parents that are their own proof of optimality', () => {
    const { distance, parent } = baselineDijkstra(rowsOf(NETWORK), { sources: [1] })
    const repeatedRing: RoadNetwork = networkOf({
      vertexTotal: 4,
      edges: [
        [1, 2, 3],
        [2, 3, 4],
        [3, 1, 1],
        [3, 4, 9],
      ],
    })

    expect(distanceViolations(NETWORK, [1], distance, parent)).toEqual([])
    expect(
      distanceViolations(
        repeatedRing,
        [1],
        baselineDijkstra(rowsOf(repeatedRing), { sources: [1] }).distance,
        baselineDijkstra(rowsOf(repeatedRing), { sources: [1] }).parent,
      ),
    ).toEqual([])
  })

  it.each([-1, 5, 1.5, Number.NaN])('reports INVALID_VERTEX for source %s', (source) => {
    expect(() => baselineDijkstra(rowsOf(NETWORK), { sources: [source] })).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-road-network',
        _tag: 'InvalidInputError',
        code: 'INVALID_VERTEX',
      }),
    )
  })

  it.each([-1, 5, 1.5, Number.NaN])('reports INVALID_VERTEX for target %s', (target) => {
    expect(() => baselineDijkstra(rowsOf(NETWORK), { sources: [1], target })).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-road-network',
        _tag: 'InvalidInputError',
        code: 'INVALID_VERTEX',
      }),
    )
  })

  it('throws the exported concrete invalid-input class for a target outside the network', () => {
    expect(() => baselineDijkstra(rowsOf(NETWORK), { sources: [1], target: 5 })).toThrowError(
      RoadNetworkInvalidInputError,
    )
    expect(() => baselineDijkstra(rowsOf(NETWORK), { sources: [1], target: 5 })).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-road-network',
        _tag: 'InvalidInputError',
        code: 'INVALID_VERTEX',
      }),
    )
  })
})
