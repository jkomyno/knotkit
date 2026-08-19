import { MstInvalidInputError } from './errors'
import type { Graph } from './graph'
import { rootParents } from './internal/root-parents'
import type { MstResult } from './mst-result'

/**
 * Compute a minimum spanning tree with a deliberately unoptimized Kruskal:
 * edges in weight order, and for each candidate a depth-first search over the
 * edges accepted so far to decide whether its endpoints are already
 * connected.
 *
 * Takes no injection, and that is the point. It shares no machinery with
 * {@link kruskal} or {@link prim} (no disjoint set, no priority queue), so a
 * defect inside `@knotkit/disjoint-set` or `@knotkit/heap` cannot push this
 * implementation's answer wrong in the same direction as theirs. That makes it
 * usable as the reference model in property tests and as the algorithmic
 * baseline the benchmark's fastest tier is measured against.
 *
 * Runs in `O(m log m + m · n)`, the sort followed by one `O(n)` connectivity
 * search per candidate edge. That is genuinely slow. The conformance sweep
 * runs it only on the smaller graphs, and the benchmark reports it only at
 * the smallest size.
 *
 * Does not mutate `graph`.
 *
 * @throws {MstInvalidInputError} With code `EMPTY_GRAPH` when the graph has
 * no vertices, or `DISCONNECTED_GRAPH` when it has more than one component.
 */
export function kruskalNaive(graph: Graph): MstResult {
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

  const treeSize = vertexCount - 1
  const treeU = new Int32Array(treeSize)
  const treeV = new Int32Array(treeSize)
  const visited = new Uint8Array(vertexCount)
  const stack = new Int32Array(vertexCount)
  let accepted = 0
  let weight = 0

  /** Depth-first search over the accepted edges only, rebuilt from scratch each call. */
  function areConnected(from: number, to: number): boolean {
    visited.fill(0)
    visited[from] = 1
    stack[0] = from
    let top = 1

    while (top > 0) {
      top -= 1
      const vertex = stack[top]

      if (vertex === to) {
        return true
      }

      for (let index = 0; index < accepted; index += 1) {
        const u = treeU[index]
        const v = treeV[index]
        const neighbour = u === vertex ? v : v === vertex ? u : -1

        if (neighbour !== -1 && visited[neighbour] === 0) {
          visited[neighbour] = 1
          stack[top] = neighbour
          top += 1
        }
      }
    }

    return false
  }

  for (let position = 0; position < edgeCount && accepted < treeSize; position += 1) {
    const edge = order[position]
    const u = edgeU[edge]
    const v = edgeV[edge]

    if (u === v || areConnected(u, v)) {
      continue
    }

    treeU[accepted] = u
    treeV[accepted] = v
    accepted += 1
    weight += edgeW[edge]
  }

  if (accepted < treeSize) {
    throw new MstInvalidInputError(
      'DISCONNECTED_GRAPH',
      `Graph is disconnected: only ${accepted} of the ${treeSize} spanning-tree edges could be accepted`,
    )
  }

  return { weight, parents: rootParents(vertexCount, treeU, treeV) }
}
