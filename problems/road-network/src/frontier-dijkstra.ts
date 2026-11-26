import { GraphInvalidInputError } from 'knotkit/graph'
import type { PriorityQueue } from 'knotkit/heap'
import type { BaselineDijkstraOptions, BaselineDijkstraResult, BaselineGraph } from './baseline-dijkstra'
import { assertNetworkVertex } from './internal/validation'

/** A numeric frontier factory bound to this road graph's vertex domain. */
export type RoadFrontier = (capacity: number) => PriorityQueue<number, number>

function checkedCost(weight: unknown, from: number, to: number): number {
  if (typeof weight !== 'number' || Number.isNaN(weight)) {
    throw new GraphInvalidInputError('INVALID_WEIGHT', `Invalid cost on edge ${from} -> ${to}`)
  }

  if (weight < 0) {
    throw new GraphInvalidInputError('NEGATIVE_WEIGHT', `Negative cost on edge ${from} -> ${to}`)
  }

  return weight
}

/**
 * A controlled replay over the same packed rows for every frontier. The
 * trusted-weight arm is restricted to the already validated road fixtures.
 *
 * @throws {RoadNetworkInvalidInputError} With INVALID_VERTEX outside the graph.
 * @throws {GraphInvalidInputError} With INVALID_WEIGHT or NEGATIVE_WEIGHT when
 * checked traversal encounters an invalid edge cost.
 */
export function frontierDijkstra(
  graph: BaselineGraph,
  options: BaselineDijkstraOptions,
  createFrontier: RoadFrontier,
  checkCosts: boolean,
): BaselineDijkstraResult {
  const { vertexCount, offsets, targets, weights } = graph
  const target = options.target ?? -1

  if (options.target !== undefined) {
    assertNetworkVertex(target, vertexCount)
  }

  const distance = new Float64Array(vertexCount).fill(Infinity)
  const parent = new Int32Array(vertexCount).fill(-1)
  const settled = new Uint8Array(vertexCount)
  const frontier = createFrontier(vertexCount)

  for (const source of options.sources) {
    assertNetworkVertex(source, vertexCount)

    if (distance[source] !== 0) {
      distance[source] = 0
      frontier.push(0, source)
    }
  }

  while (frontier.size > 0) {
    const vertex = frontier.pop()

    settled[vertex] = 1

    if (vertex === target) {
      break
    }

    const base = distance[vertex]

    for (let slot = offsets[vertex]; slot < offsets[vertex + 1]; slot++) {
      const neighbor = targets[slot]
      const weight = weights[slot]
      const cost = checkCosts ? checkedCost(weight, vertex, neighbor) : weight

      if (settled[neighbor] === 1) {
        continue
      }

      const candidate = base + cost

      if (candidate >= distance[neighbor]) {
        continue
      }

      const queued = distance[neighbor] !== Infinity

      distance[neighbor] = candidate
      parent[neighbor] = vertex

      if (queued) {
        frontier.updateKey(candidate, neighbor)
      } else {
        frontier.push(candidate, neighbor)
      }
    }
  }

  if (target !== -1) {
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      if (settled[vertex] !== 1) {
        distance[vertex] = Infinity
        parent[vertex] = -1
      }
    }
  }

  return { distance, parent }
}
