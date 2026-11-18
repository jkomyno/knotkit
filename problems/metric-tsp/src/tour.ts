import { distanceTable } from './internal/distance-table'
import { cycleLength } from './internal/tour-length'
import { assertTour } from './internal/validation'
import type { MetricTspInstance } from './instance'

/**
 * A closed tour over an instance: every vertex exactly once, plus the length of
 * walking it and returning to the first vertex.
 *
 * Every solver in this package returns this shape, so two solvers are directly
 * comparable and a caller can rank them without knowing which one answered.
 * `tour` starts wherever the solver started; two solvers may describe the same
 * cycle from different vertices, and a caller that needs a canonical start
 * rotates or reverses it.
 */
export interface TourResult {
  /** The vertices in visiting order. A permutation of `0 … vertexCount - 1`. */
  readonly tour: readonly number[]
  /** The length of the closed walk the tour describes, in the instance's distance units. */
  readonly length: number
}

/**
 * Sum the closed walk a tour describes.
 *
 * Reads only the instance's distance table, so it costs `O(n)` and never looks
 * at the injected graph layout. It is the independent check a caller or a test
 * runs after a solver answers.
 *
 * @throws {MetricTspInvalidInputError} With code `INVALID_TOUR` when the tour
 * is not a permutation of the instance's vertices: wrong length, a repeated
 * vertex, or a value outside the vertex range.
 */
export function tourLength(instance: MetricTspInstance, tour: readonly number[]): number {
  assertTour(instance.vertexCount, tour)

  return cycleLength(distanceTable(instance), instance.vertexCount, tour)
}
