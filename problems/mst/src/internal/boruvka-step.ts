import type { EdgeList } from './edge-list'
import type { EdgeOrder } from './edge-order'

/**
 * One Borůvka phase: every vertex picks its lightest incident edge, those
 * edges join the forest, and their components contract to single vertices.
 * Self-loops the contraction creates are dropped; parallel edges are kept.
 * Pushes the contracted edges' ids onto `forest` and returns the contracted
 * multigraph, which has at most half as many non-isolated vertices.
 */
export function boruvkaStep(graph: EdgeList, order: EdgeOrder, forest: number[]): EdgeList {
  const { vertexCount, u, v, id } = graph
  const lightest = new Int32Array(vertexCount).fill(-1)

  for (let edge = 0; edge < u.length; edge += 1) {
    const left = u[edge]
    const right = v[edge]

    if (lightest[left] === -1 || order.before(id[edge], id[lightest[left]])) {
      lightest[left] = edge
    }

    if (lightest[right] === -1 || order.before(id[edge], id[lightest[right]])) {
      lightest[right] = edge
    }
  }

  const parent = new Int32Array(vertexCount)

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    parent[vertex] = vertex
  }

  const find = (vertex: number): number => {
    while (parent[vertex] !== vertex) {
      parent[vertex] = parent[parent[vertex]]
      vertex = parent[vertex]
    }

    return vertex
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const edge = lightest[vertex]

    if (edge !== -1) {
      const left = find(u[edge])
      const right = find(v[edge])

      if (left !== right) {
        parent[left] = right
        forest.push(id[edge])
      }
    }
  }

  const label = new Int32Array(vertexCount).fill(-1)

  let components = 0

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const root = find(vertex)

    if (label[root] === -1) {
      label[root] = components
      components += 1
    }
  }

  return withoutSelfLoops({
    vertexCount: components,
    u: u.map((vertex) => label[find(vertex)]),
    v: v.map((vertex) => label[find(vertex)]),
    id,
  })
}

export function withoutSelfLoops(graph: EdgeList): EdgeList {
  const kept: number[] = []

  for (let edge = 0; edge < graph.u.length; edge += 1) {
    if (graph.u[edge] !== graph.v[edge]) {
      kept.push(edge)
    }
  }

  if (kept.length === graph.u.length) {
    return graph
  }

  return {
    vertexCount: graph.vertexCount,
    u: Int32Array.from(kept, (edge) => graph.u[edge]),
    v: Int32Array.from(kept, (edge) => graph.v[edge]),
    id: Int32Array.from(kept, (edge) => graph.id[edge]),
  }
}
