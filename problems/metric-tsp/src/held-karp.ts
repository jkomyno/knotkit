import { distanceTable } from './internal/distance-table'
import { assertHeldKarpBudget } from './internal/validation'
import { tourResult } from './internal/tour-result'
import type { MetricTspInstance } from './instance'
import type { TourResult } from './tour'

/**
 * Held-Karp: the exact shortest tour, by dynamic programming over subsets.
 *
 * State `(mask, last)` is the cheapest path that starts at vertex `0`, visits
 * exactly the vertices in `mask`, and ends at `last`; closing each full-set
 * state back to vertex `0` gives the optimum. Time is `O(2^n · n²)` and memory
 * is `O(2^n · n)` distances.
 *
 * The upstream assignment kept a parent table beside the costs. This port
 * reconstructs the tour from the cost table alone: from a chosen end vertex it
 * walks backwards, re-deriving each predecessor as the `k` in the previous
 * subset minimizing `cost + distance`. That is `O(n²)` extra work and half the
 * memory, which is what keeps `n = 18` inside a small allocation.
 *
 * Ties are broken toward the lowest vertex id throughout, so the same instance
 * always yields the same tour. The instance's graph layout never enters the
 * calculation: a tour here depends only on the distance table.
 *
 * @throws {MetricTspInvalidInputError} With code `TOO_MANY_CITIES` past
 * `HELD_KARP_MAX_VERTEX_COUNT`.
 */
export function heldKarp(instance: MetricTspInstance): TourResult {
  const vertexCount = instance.vertexCount

  assertHeldKarpBudget(vertexCount)

  const distances = distanceTable(instance)

  if (vertexCount === 1) {
    return tourResult(distances, vertexCount, [0])
  }

  const width = vertexCount - 1
  const subsets = 1 << width
  const best = new Float64Array(subsets * width).fill(Infinity)

  for (let vertex = 1; vertex < vertexCount; vertex += 1) {
    best[(1 << (vertex - 1)) * width + (vertex - 1)] = distances[vertex]
  }

  for (let mask = 1; mask < subsets; mask += 1) {
    const row = mask * width

    for (let last = 1; last < vertexCount; last += 1) {
      const lastBit = 1 << (last - 1)

      if ((mask & lastBit) === 0) {
        continue
      }

      const pathLength = best[row + (last - 1)]

      if (pathLength === Infinity) {
        continue
      }

      const distancesRow = last * vertexCount

      for (let next = 1; next < vertexCount; next += 1) {
        const nextBit = 1 << (next - 1)

        if ((mask & nextBit) !== 0) {
          continue
        }

        const candidate = pathLength + distances[distancesRow + next]
        const slot = (mask | nextBit) * width + (next - 1)

        if (candidate < best[slot]) {
          best[slot] = candidate
        }
      }
    }
  }

  const full = subsets - 1
  const fullRow = full * width

  let end = 1
  let cycle = best[fullRow] + distances[vertexCount]

  for (let last = 2; last < vertexCount; last += 1) {
    const candidate = best[fullRow + (last - 1)] + distances[last * vertexCount]

    if (candidate < cycle) {
      cycle = candidate
      end = last
    }
  }

  const tour: number[] = []

  let mask = full
  let last = end

  while (mask !== 0) {
    tour.push(last)

    const previousMask = mask ^ (1 << (last - 1))

    if (previousMask === 0) {
      break
    }

    let previous = 1
    let previousLength = Infinity

    for (let candidate = 1; candidate < vertexCount; candidate += 1) {
      if ((previousMask & (1 << (candidate - 1))) === 0) {
        continue
      }

      const value = best[previousMask * width + (candidate - 1)] + distances[candidate * vertexCount + last]

      if (value < previousLength) {
        previousLength = value
        previous = candidate
      }
    }

    mask = previousMask
    last = previous
  }

  tour.push(0)
  tour.reverse()

  return tourResult(distances, vertexCount, tour)
}
