import { describe, expect, it } from 'bun:test'
import { GRAPH_KINDS } from 'knotkit/graph'
import { layoutRows } from 'knotkit/testing'
import {
  METRIC_TSP_GRAPH_PRESETS,
  METRIC_TSP_MAX_VERTEX_COUNT,
  MetricTspInvalidInputError,
  type MetricTspInstance,
  type MetricTspInstanceOptions,
  type MetricTspPoint,
  metricTspInstance,
  mstWalk,
  tourLength,
} from 'src'
import { buildInstance, LINE, SQUARE } from '../support/instances'

const layouts = layoutRows(GRAPH_KINDS, METRIC_TSP_GRAPH_PRESETS)

function squareOptions(overrides: Partial<MetricTspInstanceOptions> = {}): MetricTspInstanceOptions {
  return {
    name: 'square',
    distanceKind: 'euclidean',
    points: SQUARE,
    graph: METRIC_TSP_GRAPH_PRESETS['compressed-sparse-row'],
    ...overrides,
  }
}

describe('metricTspInstance', () => {
  it('builds a symmetric distance table with a zero diagonal', () => {
    const instance = buildInstance(SQUARE)

    expect(instance.name).toBe('test')
    expect(instance.vertexCount).toBe(4)

    for (let from = 0; from < 4; from += 1) {
      expect(instance.distance(from, from)).toBe(0)

      for (let to = 0; to < 4; to += 1) {
        expect(instance.distance(from, to)).toBe(instance.distance(to, from))
      }
    }

    expect(instance.distance(0, 1)).toBe(10)
    expect(instance.distance(0, 2)).toBe(14)
    expect(instance.distance(0, 3)).toBe(10)
  })

  it('keeps the caller points, frozen and in vertex order', () => {
    const instance = buildInstance(LINE)

    expect(instance.points).toEqual([...LINE])
    expect(Object.isFrozen(instance.points)).toBe(true)
    expect(instance.points.every((point) => Object.isFrozen(point))).toBe(true)
    expect(Object.isFrozen(instance)).toBe(true)
  })

  it('copies the caller points instead of aliasing them', () => {
    const points = SQUARE.map((point) => ({ ...point }))
    const instance = buildInstance(points)

    points[0].x = 999

    expect(instance.points[0]).toEqual({ x: 0, y: 0 })
    expect(instance.distance(0, 1)).toBe(10)
  })

  it.each(layouts)('builds the complete graph in the %s layout', (layout, createGraph) => {
    const instance = metricTspInstance({ ...squareOptions(), graph: createGraph })

    expect(instance.graph.kind).toBe(layout)
    expect(instance.graph.vertexCount).toBe(4)
    expect(instance.graph.edgeCount).toBe(6)
    expect(instance.graph.directed).toBe(false)
    expect(instance.graph.weighted).toBe(true)

    const { sources, targets, weights } = instance.graph.edges()

    expect(sources).toHaveLength(6)

    for (let edge = 0; edge < sources.length; edge += 1) {
      const from = sources[edge]
      const to = targets[edge]

      expect(weights?.[edge]).toBe(instance.distance(from, to))
    }
  })

  it('builds a one-vertex instance with an empty distance table and no edges', () => {
    const instance = buildInstance([{ x: 3, y: 4 }])

    expect(instance.vertexCount).toBe(1)
    expect(instance.distance(0, 0)).toBe(0)
    expect(instance.graph.vertexCount).toBe(1)
    expect(instance.graph.edgeCount).toBe(0)
  })

  it('computes geographic distances from the same points', () => {
    const instance = buildInstance(
      [
        { x: 16.47, y: 96.1 },
        { x: 16.47, y: 94.44 },
      ],
      'geographic',
    )

    expect(instance.distanceKind).toBe('geographic')
    expect(instance.distance(0, 1)).toBe(153)
  })

  it.each([
    {
      reason: 'an instance with no vertices',
      options: { points: [] },
      code: 'INVALID_VERTEX_COUNT',
    },
    {
      reason: 'a point with a NaN coordinate',
      options: { points: [{ x: Number.NaN, y: 0 }] },
      code: 'INVALID_COORDINATE',
    },
    {
      reason: 'a point with an infinite coordinate',
      options: { points: [{ x: 0, y: Number.POSITIVE_INFINITY }] },
      code: 'INVALID_COORDINATE',
    },
    {
      reason: 'a point pair whose distance overflows',
      options: {
        points: [
          { x: -1e308, y: 0 },
          { x: 1e308, y: 0 },
        ],
      },
      code: 'INVALID_COORDINATE',
    },
    {
      reason: 'distances whose tour sum would pass Number.MAX_SAFE_INTEGER',
      options: {
        points: [
          { x: 6_000_000_000_000_002, y: 3 },
          { x: 6_000_000_000_000_001, y: 0 },
          { x: 6_000_000_000_000_002, y: 2 },
          { x: 1, y: 3 },
        ],
      },
      code: 'INVALID_COORDINATE',
    },
    {
      reason: 'a two-vertex distance one past half of Number.MAX_SAFE_INTEGER',
      options: {
        points: [
          { x: 0, y: 0 },
          { x: 2 ** 52, y: 0 },
        ],
      },
      code: 'INVALID_COORDINATE',
    },
    {
      reason: 'an instance one vertex past the distance-table budget',
      options: {
        points: Array.from({ length: METRIC_TSP_MAX_VERTEX_COUNT + 1 }, (_unused, index) => ({ x: index, y: 0 })),
      },
      code: 'MAX_CAPACITY_EXCEEDED',
    },
  ])('rejects $reason with $code', ({ options, code }) => {
    expect(() => metricTspInstance(squareOptions(options))).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-metric-tsp',
        _tag: 'InvalidInputError',
        code,
      }),
    )
  })

  it.each([
    { reason: 'a points array with missing elements', points: Array.from<MetricTspPoint>({ length: 2 }) },
    { reason: 'a null point', points: [{ x: 0, y: 0 }, null as unknown as MetricTspPoint] },
    { reason: 'a number in place of a point', points: [7 as unknown as MetricTspPoint] },
  ])('rejects $reason with INVALID_COORDINATE', ({ points }) => {
    expect(() => metricTspInstance(squareOptions({ points }))).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-metric-tsp',
        _tag: 'InvalidInputError',
        code: 'INVALID_COORDINATE',
      }),
    )
  })

  it('reads each coordinate once and stores the value it validated', () => {
    let reads = 0
    const point = {
      get x(): number {
        reads += 1
        return reads === 1 ? 0 : Number.NaN
      },
      y: 0,
    }
    const instance = buildInstance([point, { x: 3, y: 4 }])

    expect(reads).toBe(1)
    expect(instance.points[0]).toEqual({ x: 0, y: 0 })
    expect(mstWalk(instance).length).toBe(10)
  })

  it('accepts a distance whose closed tour sum stays a safe integer', () => {
    const instance = buildInstance([
      { x: 0, y: 0 },
      { x: 2 ** 51, y: 0 },
    ])

    expect(tourLength(instance, [0, 1])).toBe(2 ** 52)
  })

  it('reads a distance by vertex pair and rejects a vertex outside the instance', () => {
    const instance = buildInstance(SQUARE)

    expect(instance.distance(0, 1)).toBe(10)
    expect(instance.distance(2, 0)).toBe(14)
    expect(instance.distance(3, 3)).toBe(0)

    for (const [from, to] of [
      [0, 4],
      [-1, 0],
      [0.5, 1],
      [Number.NaN, 0],
    ]) {
      expect(() => instance.distance(from, to)).toThrowError(
        expect.objectContaining({
          moduleName: '@knotkit/problem-metric-tsp',
          _tag: 'InvalidInputError',
          code: 'INVALID_VERTEX',
        }),
      )
    }
  })

  it('exposes no writable view of the distance table a solver reads', () => {
    const instance = buildInstance([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ])

    for (const value of Object.values(instance)) {
      expect(ArrayBuffer.isView(value)).toBe(false)
    }

    expect(mstWalk(instance)).toEqual({ tour: [0, 1], length: 2, mstWeight: 1 })
  })

  it.each(layouts)('exposes only read operations of the %s graph', (_layout, createGraph) => {
    const instance = metricTspInstance({ ...squareOptions(), graph: createGraph })
    const graph = instance.graph as unknown as Record<string, unknown>

    expect(Object.isFrozen(graph)).toBe(true)

    for (const mutator of ['addVertex', 'addEdge', 'deleteEdge']) {
      expect(graph[mutator]).toBeUndefined()
    }

    expect(mstWalk(instance)).toEqual(mstWalk(buildInstance(SQUARE)))
  })

  it('solves a structural copy of an instance it did not build', () => {
    const instance = buildInstance(SQUARE)
    const copy: MetricTspInstance = { ...instance }

    expect(mstWalk(copy)).toEqual(mstWalk(instance))
    expect(tourLength(copy, [0, 1, 2, 3])).toBe(40)
  })

  it('throws its package-specific invalid-input class', () => {
    expect(() => metricTspInstance(squareOptions({ points: [] }))).toThrowError(MetricTspInvalidInputError)
  })

  it('rejects a distance kind outside DISTANCE_KINDS with INVALID_DISTANCE_KIND', () => {
    const options = squareOptions({ distanceKind: 'curvature' as never })

    expect(() => metricTspInstance(options)).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-metric-tsp',
        _tag: 'InvalidInputError',
        code: 'INVALID_DISTANCE_KIND',
      }),
    )
  })
})
