import { DISTANCE_KINDS, type DistanceKind } from '../distance'
import type { MetricTspInvalidInputErrorCode } from '../errors'
import { MetricTspInvalidInputError } from '../errors'
import { HELD_KARP_MAX_VERTEX_COUNT, METRIC_TSP_MAX_DISTANCE_BYTES, METRIC_TSP_MAX_VERTEX_COUNT } from '../limits'

/** Build the invalid-input failure every caller-contract violation in this package throws. */
export function invalidInput(code: MetricTspInvalidInputErrorCode, message: string): MetricTspInvalidInputError {
  return new MetricTspInvalidInputError(code, message)
}

/**
 * Reject a vertex count outside `1 … METRIC_TSP_MAX_VERTEX_COUNT`.
 *
 * A zero-vertex instance has no tour, so it is a caller bug rather than an
 * empty answer; one vertex has the tour `[0]` of length zero.
 */
export function assertVertexCount(vertexCount: number): void {
  if (!Number.isSafeInteger(vertexCount) || vertexCount < 1) {
    throw invalidInput('INVALID_VERTEX_COUNT', `An instance needs at least one vertex, found ${String(vertexCount)}`)
  }

  if (vertexCount > METRIC_TSP_MAX_VERTEX_COUNT) {
    throw invalidInput(
      'MAX_CAPACITY_EXCEEDED',
      `An instance of ${vertexCount} vertices needs a distance table past ${METRIC_TSP_MAX_DISTANCE_BYTES} bytes; the largest instance is ${METRIC_TSP_MAX_VERTEX_COUNT} vertices`,
    )
  }
}

/**
 * Reject an edge-weight rule this package does not implement.
 *
 * The options type already names the closed set, so this guards a caller
 * arriving from JavaScript. Without it, the rule lookup yields `undefined` and
 * the first distance call throws a bare `TypeError`, which is both the wrong
 * failure class and forbidden in `src/`.
 */
export function assertDistanceKind(distanceKind: DistanceKind): void {
  if (!(DISTANCE_KINDS as readonly string[]).includes(distanceKind)) {
    throw invalidInput(
      'INVALID_DISTANCE_KIND',
      `Expected a distance kind of ${DISTANCE_KINDS.join(' or ')}, found ${String(distanceKind)}`,
    )
  }
}

/** Reject a point whose coordinates are not finite numbers, naming the vertex that holds it. */
export function assertCoordinatePair(x: number, y: number, vertex: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw invalidInput(
      'INVALID_COORDINATE',
      `Vertex ${vertex} has coordinates (${String(x)}, ${String(y)}) that are not finite`,
    )
  }
}

/** Reject an edge-weight rule that produced no usable distance, naming the pair it joined. */
export function assertDistance(distance: number, from: number, to: number): void {
  if (!Number.isFinite(distance) || distance < 0) {
    throw invalidInput(
      'INVALID_COORDINATE',
      `Vertices ${from} and ${to} produce the distance ${String(distance)}, which is not a finite non-negative number`,
    )
  }
}

/** Reject a vertex count the exact solver would spend more than its stated allocation on. */
export function assertHeldKarpBudget(vertexCount: number): void {
  if (vertexCount > HELD_KARP_MAX_VERTEX_COUNT) {
    throw invalidInput(
      'TOO_MANY_CITIES',
      `Held-Karp holds 2^(n - 1) × (n - 1) distances, so it accepts at most ${HELD_KARP_MAX_VERTEX_COUNT} vertices, found ${vertexCount}`,
    )
  }
}

/**
 * Reject a value that is not a permutation of `0 … vertexCount - 1`.
 *
 * The public `tourLength` passes its argument through this, and it is the one
 * place that decides what a tour is, so no solver restates the rule.
 */
export function assertTour(vertexCount: number, tour: readonly number[]): void {
  if (tour.length !== vertexCount) {
    throw invalidInput('INVALID_TOUR', `A tour visits all ${vertexCount} vertices, found ${tour.length} positions`)
  }

  const seen = new Uint8Array(vertexCount)

  for (let position = 0; position < tour.length; position += 1) {
    const vertex = tour[position]

    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
      throw invalidInput(
        'INVALID_TOUR',
        `Tour position ${position} holds ${String(vertex)}, which is not a vertex of an instance with ${vertexCount} vertices`,
      )
    }

    if (seen[vertex] === 1) {
      throw invalidInput('INVALID_TOUR', `Vertex ${vertex} appears more than once in the tour`)
    }

    seen[vertex] = 1
  }
}
