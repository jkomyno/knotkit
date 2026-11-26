import { NO_PARENT } from '../mst-result'

/**
 * Orient an unrooted set of `n - 1` tree edges into a rooted parent array,
 * with vertex `0` as the root.
 *
 * Kruskal accepts edges in weight order, so it learns the tree's shape
 * without ever learning its orientation. Rather than track orientation inside
 * the union loop, where it would cost something on every accepted edge, the
 * whole tree is oriented once at the end by a breadth-first walk from the
 * root, in `O(n)` time and space.
 *
 * `treeU` and `treeV` must describe a spanning tree of `0..vertexCount - 1`.
 * Callers establish that by counting accepted unions before calling.
 */
export function rootParents(vertexCount: number, treeU: Int32Array, treeV: Int32Array): Int32Array {
  const parents = new Int32Array(vertexCount).fill(NO_PARENT)
  const edgeCount = treeU.length

  if (vertexCount <= 1) {
    return parents
  }

  // CSR over the tree edges, built the same two-pass way `parseGraph` builds
  // the graph's own adjacency: count degrees shifted one slot right, prefix
  // sum into row starts, then fill.
  const offsets = new Int32Array(vertexCount + 1)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    offsets[treeU[edge] + 1] += 1
    offsets[treeV[edge] + 1] += 1
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    offsets[vertex + 1] += offsets[vertex]
  }

  const targets = new Int32Array(2 * edgeCount)
  const cursors = offsets.slice(0, vertexCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const u = treeU[edge]
    const v = treeV[edge]

    targets[cursors[u]] = v
    cursors[u] += 1
    targets[cursors[v]] = u
    cursors[v] += 1
  }

  // Breadth-first from the root. `visited` is what stops the walk turning
  // back along the edge it arrived on. The root has no parent to compare against.
  const visited = new Uint8Array(vertexCount)
  const queue = new Int32Array(vertexCount)

  let head = 0
  let tail = 0

  visited[0] = 1
  queue[tail] = 0
  tail += 1

  while (head < tail) {
    const vertex = queue[head]

    head += 1

    for (let slot = offsets[vertex]; slot < offsets[vertex + 1]; slot += 1) {
      const neighbour = targets[slot]

      if (visited[neighbour] === 0) {
        visited[neighbour] = 1
        parents[neighbour] = vertex
        queue[tail] = neighbour
        tail += 1
      }
    }
  }

  return parents
}
