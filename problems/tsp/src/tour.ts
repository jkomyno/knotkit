import { assertTour, assertTspInstance } from './internal/validation'
import type { TspInstance } from './tsp-instance'

/** An immutable permutation of dense city indices. */
export type Tour = readonly number[]

/** Return the rounded EUC_2D distance between two cities. */
export function cityDistance(instance: TspInstance, first: number, second: number): number {
  const left = instance.points[first]
  const right = instance.points[second]
  return Math.round(Math.hypot(left.x - right.x, left.y - right.y))
}

/**
 * Return a frozen rotation of a full tour whose first city is zero.
 *
 * @throws {TspInvalidInputError} With code `INVALID_INSTANCE`, `TOO_FEW_POINTS`, or `INVALID_TOUR` when an input
 * violates the Euclidean instance or full-permutation contracts.
 */
export function canonicalTour(instance: TspInstance, tour: Tour): Tour {
  assertTspInstance(instance)
  assertTour(instance, tour)
  const zeroIndex = tour.indexOf(0)
  return Object.freeze([...tour.slice(zeroIndex), ...tour.slice(0, zeroIndex)])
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
  let cost = 0

  for (let position = 0; position < tour.length; position += 1) {
    cost += cityDistance(instance, tour[position], tour[(position + 1) % tour.length])
  }

  return cost
}
