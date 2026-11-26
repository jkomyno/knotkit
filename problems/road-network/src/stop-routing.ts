import { type Adjacency, type DijkstraResult, dijkstra } from 'knotkit/graph'

import { RoadNetworkInvalidInputError } from './errors'
import { assertNetworkVertex } from './internal/validation'

export const STOP_SEARCH_MODES = ['point-to-point', 'full-source', 'multi-target'] as const
export type StopSearchMode = (typeof STOP_SEARCH_MODES)[number]

const MAX_STOPS = 9

export interface StopDistanceTable {
  readonly stops: readonly number[]
  /** Row-major, in stop order. A leg without a path has distance `Infinity`. */
  readonly distances: Float64Array
}

export interface StopTour {
  /** The first stop is the depot. It appears again at the end. */
  readonly route: readonly number[]
  readonly distance: number
}

/**
 * Compute every ordered stop-to-stop distance over the original road graph.
 * The three modes run Dijkstra for each ordered pair, to exhaustion from each
 * stop, or until all stops settle from each stop, respectively.
 *
 * @throws {RoadNetworkInvalidInputError} With code `INVALID_STOPS` for a repeated stop or fewer than two or more than
 * nine stops, or `INVALID_VERTEX` for a stop outside the graph.
 * @throws {GraphInvalidInputError} The same graph and edge-cost errors as `dijkstra`.
 */
export function stopDistanceTable(
  graph: Adjacency,
  stops: readonly number[],
  mode: StopSearchMode,
  observe?: (result: DijkstraResult) => void,
): StopDistanceTable {
  const count = stops.length

  if (count < 2 || count > MAX_STOPS || new Set(stops).size !== count) {
    throw new RoadNetworkInvalidInputError('INVALID_STOPS', `A route needs between 2 and ${MAX_STOPS} distinct stops`)
  }

  for (const stop of stops) {
    assertNetworkVertex(stop, graph.vertexCount)
  }

  const distances = new Float64Array(count * count)

  for (const [row, source] of stops.entries()) {
    const sources = [source]

    if (mode === 'point-to-point') {
      for (const [column, target] of stops.entries()) {
        if (row !== column) {
          const result = dijkstra(graph, { sources, target })

          distances[row * count + column] = result.distance[target]
          observe?.(result)
        }
      }
    } else {
      const result = dijkstra(graph, mode === 'multi-target' ? { sources, targets: stops } : { sources })

      for (const [column, target] of stops.entries()) {
        distances[row * count + column] = result.distance[target]
      }

      observe?.(result)
    }
  }

  return { stops: [...stops], distances }
}

/**
 * Find the least-cost round trip from the first stop in a `stopDistanceTable`.
 * Try each order of the remaining stops, pruning when its cost so far already
 * meets the best tour. Runs in `O(s!)` time and `O(s)` auxiliary space.
 * Returns `undefined` when no tour has a finite cost. Ties keep the first
 * order in input order. A road path between scheduled stops can pass through
 * another stop along the way.
 */
export function shortestStopTour({ stops, distances }: StopDistanceTable): StopTour | undefined {
  const count = stops.length
  const visited = new Uint8Array(count)
  const route = [stops[0]]

  let best: StopTour | undefined

  function visit(from: number, cost: number): void {
    if (route.length === count) {
      const distance = cost + distances[from * count]

      if (distance < (best?.distance ?? Infinity)) {
        best = { route: [...route, stops[0]], distance }
      }

      return
    }

    for (let next = 1; next < count; next += 1) {
      const candidate = cost + distances[from * count + next]

      if (visited[next] !== 0 || candidate >= (best?.distance ?? Infinity)) {
        continue
      }

      visited[next] = 1
      route.push(stops[next])
      visit(next, candidate)
      route.pop()
      visited[next] = 0
    }
  }

  visit(0, 0)
  return best
}
