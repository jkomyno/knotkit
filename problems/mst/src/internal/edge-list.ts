/** A multigraph over `0..vertexCount - 1`; `id` names each edge by its index in the input graph. */
export interface EdgeList {
  readonly vertexCount: number
  readonly u: Int32Array
  readonly v: Int32Array
  readonly id: Int32Array
}

/** The sub-multigraph on `edges`, relabelled onto the vertices those edges touch. */
export function inducedEdgeList(graph: EdgeList, edges: ArrayLike<number>): EdgeList {
  const label = new Int32Array(graph.vertexCount).fill(-1)
  const u = new Int32Array(edges.length)
  const v = new Int32Array(edges.length)
  const id = new Int32Array(edges.length)

  let vertexCount = 0

  for (let index = 0; index < edges.length; index += 1) {
    const edge = edges[index]
    const left = graph.u[edge]
    const right = graph.v[edge]

    if (label[left] === -1) {
      label[left] = vertexCount
      vertexCount += 1
    }

    if (label[right] === -1) {
      label[right] = vertexCount
      vertexCount += 1
    }

    u[index] = label[left]
    v[index] = label[right]
    id[index] = graph.id[edge]
  }

  return { vertexCount, u, v, id }
}

/** The number of vertices with at least one incident edge. */
export function touchedVertexCount(graph: EdgeList): number {
  const touched = new Uint8Array(graph.vertexCount)

  let count = 0

  for (let edge = 0; edge < graph.u.length; edge += 1) {
    const left = graph.u[edge]
    const right = graph.v[edge]

    if (touched[left] === 0) {
      touched[left] = 1
      count += 1
    }

    if (touched[right] === 0) {
      touched[right] = 1
      count += 1
    }
  }

  return count
}
