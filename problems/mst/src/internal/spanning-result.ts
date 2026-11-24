import { MstInvalidInputError } from '../errors'
import type { Graph } from '../graph'
import type { MstResult } from '../mst-result'
import type { EdgeList } from './edge-list'
import { rootParents } from './root-parents'

/** The graph's edge list in file order, each edge named by its index. */
export function graphEdgeList(graph: Graph): EdgeList {
  return {
    vertexCount: graph.vertexCount,
    u: graph.edgeU,
    v: graph.edgeV,
    id: Int32Array.from({ length: graph.edgeCount }, (_edge, index) => index),
  }
}

/**
 * Turn a spanning forest, given as input edge ids, into the rooted result.
 *
 * @throws {MstInvalidInputError} With code `DISCONNECTED_GRAPH` when the forest has fewer than `n - 1` edges.
 */
export function spanningResult(graph: Graph, forest: readonly number[]): MstResult {
  const treeSize = graph.vertexCount - 1

  if (forest.length < treeSize) {
    throw new MstInvalidInputError(
      'DISCONNECTED_GRAPH',
      `Graph is disconnected: only ${forest.length} of the ${treeSize} spanning-tree edges could be accepted`,
    )
  }

  let weight = 0

  for (const edge of forest) {
    weight += graph.edgeW[edge]
  }

  return {
    weight,
    parents: rootParents(
      graph.vertexCount,
      Int32Array.from(forest, (edge) => graph.edgeU[edge]),
      Int32Array.from(forest, (edge) => graph.edgeV[edge]),
    ),
  }
}

/** @throws {MstInvalidInputError} With code `EMPTY_GRAPH` when the graph has no vertices. */
export function assertHasVertices(graph: Graph): void {
  if (graph.vertexCount === 0) {
    throw new MstInvalidInputError('EMPTY_GRAPH', 'A minimum spanning tree is undefined for a graph with no vertices')
  }
}
