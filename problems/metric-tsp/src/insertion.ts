import { uniformInt, type RandomSource } from '@knotkit/prng'
import { distanceTable } from './internal/distance-table'
import { tourResult } from './internal/tour-result'
import type { MetricTspInstance } from './instance'
import type { TourResult } from './tour'

/**
 * What both insertion heuristics need from the caller: one source of randomness
 * for the starting vertex.
 *
 * The heuristic itself is deterministic once that vertex is chosen, so the same
 * seed and instance replay the same tour.
 */
export interface InsertionOptions {
  /**
   * Source of the starting vertex's index. One `uniformInt` selection reads it:
   * usually one value, but a value in the rejection region is discarded and
   * another read, so a scripted source needs more than one value to cover every
   * case. The heuristic reads nothing from it after the start is chosen.
   */
  readonly random: RandomSource
}

/**
 * Build a tour by repeatedly inserting the vertex that is closest to, or
 * farthest from, the partial circuit.
 *
 * Both heuristics share one body because they differ only in which candidate
 * wins and where the first vertex comes from:
 *
 * 1. Start at a uniformly drawn vertex, then pick its nearest neighbor.
 * 2. Pick the not-yet-inserted vertex whose distance to the circuit is smallest
 *    (closest insertion) or largest (farthest insertion).
 * 3. Insert it at the position that adds the least length.
 * 4. Repeat until every vertex is in the circuit.
 *
 * The upstream assignment recomputed each candidate's distance to the circuit
 * from scratch on every step, which is `O(n³)` overall. This port keeps a
 * running minimum per unvisited vertex and an insertion scan over the circuit,
 * which costs `O(n²)`. Ties go to the lowest vertex id and to the earliest
 * insertion position, so the answer does not depend on iteration order.
 *
 * One choice differs from upstream on purpose. Upstream's nearest-neighbor
 * lookup skipped every zero entry of the start's row, which also skipped a
 * distinct vertex whose rounded distance is zero. This port excludes only the
 * start itself, so a coincident or sub-unit neighbor is the nearest one, as the
 * distance says it is.
 *
 * The injected graph layout is not read here: an insertion tour depends only on
 * the distance table.
 */
function insertionTour(instance: MetricTspInstance, options: InsertionOptions, farthest: boolean): TourResult {
  const vertexCount = instance.vertexCount
  const distances = distanceTable(instance)
  const start = uniformInt(options.random, vertexCount)

  if (vertexCount === 1) {
    return tourResult(distances, vertexCount, [0])
  }

  const inTour = new Uint8Array(vertexCount)
  let second = start === 0 ? 1 : 0

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (vertex !== start && distances[start * vertexCount + vertex] < distances[start * vertexCount + second]) {
      second = vertex
    }
  }

  const tour: number[] = [start, second]

  inTour[start] = 1
  inTour[second] = 1

  const nearest = new Float64Array(vertexCount)

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (inTour[vertex] === 0) {
      nearest[vertex] = Math.min(distances[vertex * vertexCount + start], distances[vertex * vertexCount + second])
    }
  }

  while (tour.length < vertexCount) {
    let selected = 0

    while (inTour[selected] === 1) {
      selected += 1
    }

    let best = nearest[selected]

    for (let vertex = selected + 1; vertex < vertexCount; vertex += 1) {
      if (inTour[vertex] === 1) {
        continue
      }

      if (farthest ? nearest[vertex] > best : nearest[vertex] < best) {
        best = nearest[vertex]
        selected = vertex
      }
    }

    let position = 0
    let increase = Infinity

    for (let index = 0; index < tour.length; index += 1) {
      const from = tour[index]
      const to = tour[(index + 1) % tour.length]
      const candidate =
        distances[from * vertexCount + selected] +
        distances[selected * vertexCount + to] -
        distances[from * vertexCount + to]

      if (candidate < increase) {
        increase = candidate
        position = index + 1
      }
    }

    tour.splice(position, 0, selected)
    inTour[selected] = 1

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (inTour[vertex] === 0 && distances[selected * vertexCount + vertex] < nearest[vertex]) {
        nearest[vertex] = distances[selected * vertexCount + vertex]
      }
    }
  }

  return tourResult(distances, vertexCount, tour)
}

/**
 * Closest insertion: grow a circuit by inserting the vertex nearest to it.
 *
 * Simpler than farthest insertion and usually worse: on the vendored fixtures
 * it lands further above the known optimum than farthest insertion does.
 *
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when
 * `options.random` returns a value outside `[0, 1)`.
 */
export function closestInsertion(instance: MetricTspInstance, options: InsertionOptions): TourResult {
  return insertionTour(instance, options, false)
}

/**
 * Farthest insertion: grow a circuit by inserting the vertex farthest from it.
 *
 * Inserting distant vertices early fixes the tour's outline while the circuit
 * is still cheap to change, which is why it lands closer to the optimum than
 * closest insertion on the vendored fixtures. The result is a permutation and
 * a length, not a bound: the dataset suite only checks that it never beats the
 * known optimum.
 *
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when
 * `options.random` returns a value outside `[0, 1)`.
 */
export function farthestInsertion(instance: MetricTspInstance, options: InsertionOptions): TourResult {
  return insertionTour(instance, options, true)
}
