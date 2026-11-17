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
