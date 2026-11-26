import { uncheckedEuclideanDistance2D } from 'knotkit/distance'
import type { Tour } from '../tour'
import type { TspInstance } from '../tsp-instance'

// Bind the distance function once for the tour scoring loops.
const distanceBetweenPoints = uncheckedEuclideanDistance2D

/**
 * Return the rounded EUC_2D distance between two cities of a validated instance.
 *
 * The caller supplies positions from the validated instance.
 */
export function cityDistance(instance: TspInstance, first: number, second: number): number {
  const left = instance.points[first]
  const right = instance.points[second]

  return Math.round(distanceBetweenPoints(left.x, left.y, right.x, right.y))
}

/** Cost a closed tour whose instance and permutation the caller has already validated. */
export function uncheckedTourCost(instance: TspInstance, tour: Tour): number {
  let cost = 0

  for (let position = 0; position < tour.length; position += 1) {
    cost += cityDistance(instance, tour[position], tour[(position + 1) % tour.length])
  }

  return cost
}

/** Rotate a validated full tour so that it starts at city zero. */
export function uncheckedCanonicalTour(tour: Tour): Tour {
  const zeroIndex = tour.indexOf(0)

  return Object.freeze([...tour.slice(zeroIndex), ...tour.slice(0, zeroIndex)])
}

/**
 * Cost deltas for the four local-search moves.
 *
 * Each move rewrites a bounded set of edges and leaves the rest of the cycle intact, so the cost
 * change is the replaced edges minus the original ones. `first` and `second` are ascending
 * positions with `1 <= first < second < tour.length`, which is what `samplePair(random, 1, length)`
 * produces, so position zero is never disturbed and `first - 1` is always in range.
 *
 * Distances are rounded to integers, so a delta plus the previous cost is exactly the new cost.
 */
function boundaries(tour: Tour, first: number, second: number) {
  return {
    beforeFirst: tour[first - 1],
    atFirst: tour[first],
    afterFirst: tour[first + 1],
    beforeSecond: tour[second - 1],
    atSecond: tour[second],
    afterSecond: tour[(second + 1) % tour.length],
  }
}

/** Reversing `first..second` replaces only the two edges bounding the segment. */
export function inversionDelta(instance: TspInstance, tour: Tour, first: number, second: number): number {
  const { beforeFirst, atFirst, atSecond, afterSecond } = boundaries(tour, first, second)

  return (
    cityDistance(instance, beforeFirst, atSecond) +
    cityDistance(instance, atFirst, afterSecond) -
    cityDistance(instance, beforeFirst, atFirst) -
    cityDistance(instance, atSecond, afterSecond)
  )
}

/** Exchanging the two positions rewrites the edges around each, which overlap when adjacent. */
export function swapDelta(instance: TspInstance, tour: Tour, first: number, second: number): number {
  const { beforeFirst, atFirst, afterFirst, beforeSecond, atSecond, afterSecond } = boundaries(tour, first, second)

  if (second === first + 1) {
    // The shared middle edge keeps the same endpoints, so only the outer two change.
    return (
      cityDistance(instance, beforeFirst, atSecond) +
      cityDistance(instance, atFirst, afterSecond) -
      cityDistance(instance, beforeFirst, atFirst) -
      cityDistance(instance, atSecond, afterSecond)
    )
  }

  return (
    cityDistance(instance, beforeFirst, atSecond) +
    cityDistance(instance, atSecond, afterFirst) +
    cityDistance(instance, beforeSecond, atFirst) +
    cityDistance(instance, atFirst, afterSecond) -
    cityDistance(instance, beforeFirst, atFirst) -
    cityDistance(instance, atFirst, afterFirst) -
    cityDistance(instance, beforeSecond, atSecond) -
    cityDistance(instance, atSecond, afterSecond)
  )
}

/** Rotating the segment left moves the first city to the segment's tail. */
export function rotateLeftDelta(instance: TspInstance, tour: Tour, first: number, second: number): number {
  const { beforeFirst, atFirst, afterFirst, atSecond, afterSecond } = boundaries(tour, first, second)

  if (second === first + 1) {
    return swapDelta(instance, tour, first, second)
  }

  return (
    cityDistance(instance, beforeFirst, afterFirst) +
    cityDistance(instance, atSecond, atFirst) +
    cityDistance(instance, atFirst, afterSecond) -
    cityDistance(instance, beforeFirst, atFirst) -
    cityDistance(instance, atFirst, afterFirst) -
    cityDistance(instance, atSecond, afterSecond)
  )
}

/** Rotating the segment right moves the last city to the segment's head. */
export function rotateRightDelta(instance: TspInstance, tour: Tour, first: number, second: number): number {
  const { beforeFirst, atFirst, beforeSecond, atSecond, afterSecond } = boundaries(tour, first, second)

  if (second === first + 1) {
    return swapDelta(instance, tour, first, second)
  }

  return (
    cityDistance(instance, beforeFirst, atSecond) +
    cityDistance(instance, atSecond, atFirst) +
    cityDistance(instance, beforeSecond, afterSecond) -
    cityDistance(instance, beforeFirst, atFirst) -
    cityDistance(instance, beforeSecond, atSecond) -
    cityDistance(instance, atSecond, afterSecond)
  )
}
