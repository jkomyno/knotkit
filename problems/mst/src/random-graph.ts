import { type RandomSource, uniformInt } from 'knotkit/prng'
import { MstInvalidInputError } from './errors'
import { type Graph, graphFromEdges } from './graph'

const WEIGHT_RANGE = 1_000_000_000

/**
 * Draw a connected multigraph: a random recursive tree over `vertexCount`
 * vertices, then `edgeCount - (vertexCount - 1)` edges between uniformly
 * drawn endpoints, which may repeat or loop. Weights are uniform in
 * `0..10⁹ - 1`. The vendored fixtures stop at `m ≈ 1.33n`; this is how the
 * benchmark and the demo reach the denser graphs where Borůvka's contractions
 * stop removing most edges each phase.
 *
 * Consumes `random` deterministically, so a seeded source reproduces the graph.
 *
 * @throws {MstInvalidInputError} With code `INVALID_GRAPH_SIZE` when
 * `vertexCount` is not a positive integer or `edgeCount` is not an integer
 * of at least `vertexCount - 1`.
 */
export function randomGraph(vertexCount: number, edgeCount: number, random: RandomSource): Graph {
  if (!Number.isSafeInteger(vertexCount) || vertexCount < 1) {
    throw new MstInvalidInputError(
      'INVALID_GRAPH_SIZE',
      `randomGraph expects a positive integer vertexCount, received ${vertexCount}`,
    )
  }

  if (!Number.isSafeInteger(edgeCount) || edgeCount < vertexCount - 1) {
    throw new MstInvalidInputError(
      'INVALID_GRAPH_SIZE',
      `randomGraph expects an integer edgeCount of at least vertexCount - 1 = ${vertexCount - 1}, received ${edgeCount}`,
    )
  }

  const edgeU = new Int32Array(edgeCount)
  const edgeV = new Int32Array(edgeCount)
  const edgeW = new Int32Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const isTreeEdge = edge < vertexCount - 1

    edgeU[edge] = isTreeEdge ? uniformInt(random, edge + 1) : uniformInt(random, vertexCount)
    edgeV[edge] = isTreeEdge ? edge + 1 : uniformInt(random, vertexCount)
    edgeW[edge] = uniformInt(random, WEIGHT_RANGE)
  }

  return graphFromEdges(vertexCount, edgeU, edgeV, edgeW)
}
