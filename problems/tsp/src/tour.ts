import { uncheckedCanonicalTour, uncheckedTourCost } from './internal/tour-math'
import { assertTour, assertTspInstance } from './internal/validation'
import type { TspInstance } from './tsp-instance'

/** An immutable permutation of dense city indices. */
export type Tour = readonly number[]

/**
 * Return a frozen rotation of a full tour whose first city is zero.
 *
 * @throws {TspInvalidInputError} With code `INVALID_INSTANCE`, `TOO_FEW_POINTS`, or `INVALID_TOUR` when an input
 * violates the Euclidean instance or full-permutation contracts.
 */
export function canonicalTour(instance: TspInstance, tour: Tour): Tour {
  assertTspInstance(instance)
  assertTour(instance, tour)
  return uncheckedCanonicalTour(tour)
}

/**
 * Compute the rounded Euclidean cost of a full closed tour without mutating or caching in its array.
 *
 * Runs in O(n) time and O(n) validation space. The closing edge from the last city to the first is included.
 *
 * @throws {TspInvalidInputError} With code `INVALID_INSTANCE`, `TOO_FEW_POINTS`, or `INVALID_TOUR` when an input
 * violates the Euclidean instance or full-permutation contracts.
 */
export function tourCost(instance: TspInstance, tour: Tour): number {
  assertTspInstance(instance)
  assertTour(instance, tour)
  return uncheckedTourCost(instance, tour)
}
