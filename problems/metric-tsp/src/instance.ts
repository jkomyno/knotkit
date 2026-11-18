import { DISTANCE_RULES, type DistanceKind, type MetricTspPoint } from './distance'
import type { DistanceGraphFactory, ReadOnlyGraph } from './injection'
import { registerDistanceTable } from './internal/distance-table'
import { readOnlyGraph } from './internal/read-only-graph'
import {
  assertDistance,
  assertDistanceKind,
  assertVertex,
  assertVertexCount,
  maxDistance,
  readPoint,
} from './internal/validation'

/**
 * A complete, undirected, weighted graph whose weights are the instance's
 * distances, in one of the caller's storage layouts.
 *
 * The instance carries two views of the same measurement. `distance` reads a
 * dense symmetric table by vertex pair; `graph` is the same values behind
 * `@knotkit/graph`'s `Graph` contract, which an algorithm that walks a
 * vertex's neighbors reads through `forEachNeighbor`. Selected-edge algorithms
 * such as Held-Karp and the insertion heuristics index the table, and the
 * MST-based walk uses the graph, so the injected layout is the axis the walk is
 * measured across.
 *
 * `graph.vertexCount` equals `vertexCount`, `graph.edgeCount` is
 * `n (n - 1) / 2`, and `graph` is undirected and weighted. Neither view can
 * change what a solver reads: the table stays inside this package, and `graph`
 * is a frozen object carrying only the `Graph` read members, so the
 * `adjacency-list` layout's mutators are not reachable through it. The
 * instance object is frozen so no view can be swapped.
 */
export interface MetricTspInstance {
  /** The label the instance was built with, such as a TSPLIB `NAME`. */
  readonly name: string
  /**
   * The edge-weight rule that produced {@link distances}.
   *
   * Named `distanceKind` rather than `kind` because an instance has two
   * discriminants: this one, and the storage layout in `graph.kind`.
   */
  readonly distanceKind: DistanceKind
  /** The points the distances were computed from, in vertex order. */
  readonly points: readonly MetricTspPoint[]
  /** Number of vertices; tours are permutations of `0 … vertexCount - 1`. */
  readonly vertexCount: number
  /**
   * The distance between two vertices: symmetric, zero from a vertex to itself.
   * `O(1)`.
   *
   * @throws {MetricTspInvalidInputError} With code `INVALID_VERTEX` when either
   * argument is not an integer in `0 … vertexCount - 1`.
   */
  readonly distance: (from: number, to: number) => number
  /** The same distances as a complete graph in the injected storage layout, read-only. */
  readonly graph: ReadOnlyGraph
}

/** What a TSPLIB file, or any caller with coordinates, says about an instance before a layout is chosen. */
export interface MetricTspInstanceInput {
  readonly name: string
  readonly distanceKind: DistanceKind
  readonly points: readonly MetricTspPoint[]
}

/** Everything {@link metricTspInstance} needs: the measurements, and the layout to answer neighbor walks with. */
export interface MetricTspInstanceOptions extends MetricTspInstanceInput {
  readonly graph: DistanceGraphFactory
}

/**
 * Build one instance: compute the distance table, then construct the complete
 * graph over it with the injected factory.
 *
 * Construction reads each caller coordinate once, validates that copy, and
 * never reads the caller's points again, so a caller may reuse its array. The distance table is `O(n²)` and the graph is
 * built from `GraphEdges` columns rather than tuples, which is the form both
 * sides already hold.
 *
 * @throws {MetricTspInvalidInputError} With code `INVALID_VERTEX_COUNT` for an
 * instance without vertices, `MAX_CAPACITY_EXCEEDED` past
 * `METRIC_TSP_MAX_VERTEX_COUNT`, `INVALID_DISTANCE_KIND` for a `distanceKind`
 * outside `DISTANCE_KINDS`, or `INVALID_COORDINATE` for a missing point, a
 * non-finite coordinate, a point pair that produces no finite distance, or a
 * distance past `floor(Number.MAX_SAFE_INTEGER / vertexCount)`, where a tour's
 * summed length would stop being an exact integer.
 * @throws {GraphInvalidInputError} Whatever the injected factory rejects; this
 * package passes a complete simple graph and does not restate graph's rules.
 */
export function metricTspInstance(options: MetricTspInstanceOptions): MetricTspInstance {
  const { name, distanceKind, points, graph: createGraph } = options
  const vertexCount = points.length

  assertVertexCount(vertexCount)
  assertDistanceKind(distanceKind)

  const rule = DISTANCE_RULES[distanceKind]
  const frozenPoints: MetricTspPoint[] = []
  const distances = new Float64Array(vertexCount * vertexCount)

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    frozenPoints.push(readPoint(points[vertex], vertex))
  }

  const bound = maxDistance(vertexCount)
  const edgeCount = (vertexCount * (vertexCount - 1)) / 2
  const sources = new Int32Array(edgeCount)
  const targets = new Int32Array(edgeCount)
  const weights = new Float64Array(edgeCount)
  let edge = 0

  for (let from = 0; from < vertexCount; from += 1) {
    const row = from * vertexCount

    for (let to = from + 1; to < vertexCount; to += 1) {
      const distance = rule(frozenPoints[from], frozenPoints[to])

      assertDistance(distance, from, to, bound)
      distances[row + to] = distance
      distances[to * vertexCount + from] = distance

      sources[edge] = from
      targets[edge] = to
      weights[edge] = distance
      edge += 1
    }
  }

  const graph = createGraph({
    vertexCount,
    directed: false,
    weighted: true,
    edges: { sources, targets, weights },
  })

  const instance: MetricTspInstance = Object.freeze({
    name,
    distanceKind,
    points: Object.freeze(frozenPoints),
    vertexCount,
    distance: (from: number, to: number): number => {
      assertVertex(from, vertexCount)
      assertVertex(to, vertexCount)

      return distances[from * vertexCount + to]
    },
    graph: readOnlyGraph(graph),
  })

  registerDistanceTable(instance, distances)

  return instance
}
