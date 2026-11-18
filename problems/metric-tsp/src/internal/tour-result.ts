import type { TourResult } from '../tour'
import { cycleLength } from './tour-length'

/**
 * Close a solver's permutation into a {@link TourResult}: freeze the tour
 * array, then sum its closed walk.
 *
 * Every solver ends here, so the freeze that keeps an answer immutable and the
 * summation that gives it a length exist once rather than four times.
 */
export function tourResult(distances: Float64Array, vertexCount: number, tour: readonly number[]): TourResult {
  return Object.freeze({ tour: Object.freeze(tour), length: cycleLength(distances, vertexCount, tour) })
}
