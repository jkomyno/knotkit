import { assertTspInstance } from './internal/validation'
import { cityDistance } from './internal/tour-math'
import { canonicalTour } from './tour'
import type { Tour } from './tour'
import type { TspInstance } from './tsp-instance'

function farthestPair(instance: TspInstance): readonly [number, number] {
  let first = 0
  let second = 1
  // Every rounded Euclidean distance is non-negative, so the loop's own first
  // iteration selects the (0, 1) pair without a duplicate pre-loop measurement.
  let farthestDistance = -1

  for (let left = 0; left < instance.points.length - 1; left += 1) {
    for (let right = left + 1; right < instance.points.length; right += 1) {
      const distance = cityDistance(instance, left, right)

      if (distance > farthestDistance) {
        first = left
        second = right
        farthestDistance = distance
      }
    }
  }

  return [first, second]
}

/**
 * Construct a deterministic Euclidean tour with the farthest-insertion heuristic.
 *
 * Equal farthest-city choices use the lower city index. Equal insertion deltas use the earlier circuit edge. The
 * nearest-circuit distance for every unvisited city is updated incrementally, giving O(n^2) time and O(n) auxiliary
 * space. The returned tour is frozen and starts with city zero.
 *
 * @throws {TspInvalidInputError} With code `INVALID_INSTANCE` or `TOO_FEW_POINTS` for an invalid instance.
 */
export function farthestInsertion(instance: TspInstance): Tour {
  assertTspInstance(instance)
  const [first, second] = farthestPair(instance)
  const circuit = [first, second]
  const visited = new Uint8Array(instance.points.length)
  const nearestCircuitDistance = new Float64Array(instance.points.length)

  visited[first] = 1
  visited[second] = 1

  for (let city = 0; city < instance.points.length; city += 1) {
    if (visited[city] === 0) {
      nearestCircuitDistance[city] = Math.min(cityDistance(instance, city, first), cityDistance(instance, city, second))
    }
  }

  while (circuit.length < instance.points.length) {
    let selected = -1
    let selectedDistance = -1

    for (let city = 0; city < instance.points.length; city += 1) {
      if (visited[city] === 0 && nearestCircuitDistance[city] > selectedDistance) {
        selected = city
        selectedDistance = nearestCircuitDistance[city]
      }
    }

    let insertionEdge = 0
    let insertionDelta = Number.POSITIVE_INFINITY

    for (let edge = 0; edge < circuit.length; edge += 1) {
      const left = circuit[edge]
      const right = circuit[(edge + 1) % circuit.length]
      const delta =
        cityDistance(instance, left, selected) +
        cityDistance(instance, selected, right) -
        cityDistance(instance, left, right)

      if (delta < insertionDelta) {
        insertionEdge = edge
        insertionDelta = delta
      }
    }

    circuit.splice(insertionEdge + 1, 0, selected)
    visited[selected] = 1

    for (let city = 0; city < instance.points.length; city += 1) {
      if (visited[city] === 0) {
        nearestCircuitDistance[city] = Math.min(nearestCircuitDistance[city], cityDistance(instance, city, selected))
      }
    }
  }

  return canonicalTour(instance, circuit)
}
