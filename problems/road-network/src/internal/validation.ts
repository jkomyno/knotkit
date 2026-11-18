import { RoadNetworkInvalidInputError } from '../errors'

/**
 * Validate a vertex against a network's dense range `0..vertexCount - 1`.
 *
 * @throws {RoadNetworkInvalidInputError} With code `INVALID_VERTEX` when
 * `vertex` is not a safe integer in that range.
 */
export function assertNetworkVertex(vertex: number, vertexCount: number): void {
  if (!Number.isSafeInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
    throw new RoadNetworkInvalidInputError(
      'INVALID_VERTEX',
      `Vertex must be an integer between 0 and ${vertexCount - 1}, found ${String(vertex)}`,
    )
  }
}

/**
 * Whether `vertexCount` is a count some layout could hold at all: a
 * non-negative safe integer. Each layout's own upper bound is checked beside it.
 */
export function isVertexCount(vertexCount: number): boolean {
  return Number.isSafeInteger(vertexCount) && vertexCount >= 0
}

/**
 * Validate that a built graph kept every edge of the network it was built from.
 *
 * @throws {RoadNetworkInvalidInputError} With code `PARALLEL_EDGE` when the
 * graph holds fewer edges than the network, which is what a layout with one
 * cell per ordered pair does to a repeated pair of equal weight.
 */
export function assertEdgesKept(keptCount: number, networkCount: number, kind: string): void {
  if (keptCount !== networkCount) {
    throw new RoadNetworkInvalidInputError(
      'PARALLEL_EDGE',
      `The ${kind} layout kept ${keptCount} of the network's ${networkCount} edges; it holds one edge per ordered pair, and the network repeats a pair`,
    )
  }
}
