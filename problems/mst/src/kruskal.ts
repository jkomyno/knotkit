import { MstInvalidInputError } from './errors'
import type { Graph } from './graph'
import type { DisjointSetFactory } from './injection'
import { rootParents } from './internal/root-parents'
import type { MstResult } from './mst-result'

/** Dependencies {@link kruskal} takes by injection. */
export interface KruskalOptions {
  /** Builds the disjoint set the algorithm tracks components in. */
  readonly disjointSet: (vertexCount: number) => Pick<ReturnType<DisjointSetFactory>, 'unite'>
}

/**
 * Compute a minimum spanning tree of `graph` with Kruskal's algorithm,
 * running over whichever disjoint-set layout `options.disjointSet` builds.
 *
 * Edges are visited in non-decreasing weight order and accepted when their
 * endpoints still belong to different components, which `unite` reports by
 * returning `true`. The sweep stops as soon as `n - 1` edges are accepted
 * rather than draining the remaining list.
 *
 * Runs in `O(m log m)`, dominated by the sort, plus `O(m α(n))` for the
 * unions. The injected layout moves only the union term, and the sort term is
 * identical across all three, which is worth remembering when reading the
 * benchmark: a layout that halves union cost still moves the total by much
 * less than half.
 *
 * The sort permutation lives in a `Uint32Array` rather than a boxed `number[]`,
 * and the accepted edges are oriented into a rooted parent array by one final
 * `O(n)` walk, kept out of the hot union loop. That walk is inside the timed
 * region for both solver families, so Prim and Kruskal stay comparable.
 *
 * Does not mutate `graph`.
 *
 * @throws {MstInvalidInputError} With code `EMPTY_GRAPH` when the graph has
 * no vertices, or `DISCONNECTED_GRAPH` when it has more than one component.
 */
export function kruskal(graph: Graph, options: KruskalOptions): MstResult {
  const { vertexCount, edgeCount, edgeU, edgeV, edgeW } = graph

  if (vertexCount === 0) {
    throw new MstInvalidInputError('EMPTY_GRAPH', 'A minimum spanning tree is undefined for a graph with no vertices')
  }

  if (vertexCount === 1) {
    return { weight: 0, parents: rootParents(1, new Int32Array(0), new Int32Array(0)) }
  }

  const order = new Uint32Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    order[edge] = edge
  }

  order.sort((left, right) => edgeW[left] - edgeW[right])

  const components = options.disjointSet(vertexCount)
  const treeSize = vertexCount - 1
  const treeU = new Int32Array(treeSize)
  const treeV = new Int32Array(treeSize)
  let accepted = 0
  let weight = 0

  for (let position = 0; position < edgeCount && accepted < treeSize; position += 1) {
    const edge = order[position]
    const u = edgeU[edge]
    const v = edgeV[edge]

    // A self-loop unites a vertex with itself and a redundant parallel edge
    // unites two already-joined components. Both return `false`, so neither
    // needs a filtering pass of its own.
    if (components.unite(u, v)) {
      treeU[accepted] = u
      treeV[accepted] = v
      accepted += 1
      weight += edgeW[edge]
    }
  }

  if (accepted < treeSize) {
    throw new MstInvalidInputError(
      'DISCONNECTED_GRAPH',
      `Graph is disconnected: only ${accepted} of the ${treeSize} spanning-tree edges could be accepted`,
    )
  }

  return { weight, parents: rootParents(vertexCount, treeU, treeV) }
}
