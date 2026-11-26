import type { EdgeOrder } from './edge-order'

/** Answer for a query whose endpoints are the same vertex: the path has no edges. */
export const EMPTY_PATH = -1
/** Answer for a query whose endpoints lie in different trees. */
export const NO_PATH = -2

/**
 * The heaviest edge id on the forest path between each query pair, or
 * {@link EMPTY_PATH} / {@link NO_PATH}. Lemma 2.9 of the paper, through
 * King's simplification of Komlós (Algorithmica 18, 1997):
 *
 * 1. Run Borůvka on the forest itself and record the merges as a tree B whose
 *    leaves are the vertices. Every internal node has at least two children
 *    and all leaves of one tree share a depth, and the heaviest edge on a
 *    forest path equals the heaviest on the B path between the same leaves.
 * 2. Split each query at its lowest common ancestor in B. Walking B top-down,
 *    each node keeps the heaviest edge up to every ancestor some query below
 *    it ends at. Those maxima fall as the ancestor gets closer, so a child
 *    finds which of them its own parent edge overrides by binary search.
 *
 * Step 1 costs `O(n)` comparisons and step 2 `O(n log((q + n) / n) + q)`.
 */
export function forestPathMaxima(
  vertexCount: number,
  edgeU: Int32Array,
  edgeV: Int32Array,
  edgeId: Int32Array,
  forest: readonly number[],
  queryU: Int32Array,
  queryV: Int32Array,
  order: EdgeOrder,
): Int32Array {
  const capacity = 2 * vertexCount
  const parent = new Int32Array(capacity).fill(-1)
  const parentEdge = new Int32Array(capacity).fill(-1)
  const nodeOf = new Int32Array(vertexCount)
  const union = new Int32Array(vertexCount)
  const group = new Int32Array(vertexCount)
  const lightest = new Int32Array(vertexCount).fill(-1)
  const mergedNode = new Int32Array(vertexCount).fill(-1)
  const touched = new Int32Array(vertexCount)
  const pending = Int32Array.from(forest)

  let pendingCount = pending.length
  let nodeCount = vertexCount

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    nodeOf[vertex] = vertex
    union[vertex] = vertex
  }

  const find = (vertex: number): number => {
    while (union[vertex] !== vertex) {
      union[vertex] = union[union[vertex]]
      vertex = union[vertex]
    }

    return vertex
  }
  const groupRoot = (component: number): number => {
    while (group[component] !== component) {
      group[component] = group[group[component]]
      component = group[component]
    }

    return component
  }

  while (pendingCount > 0) {
    let touchedCount = 0
    const offer = (component: number, edge: number): void => {
      if (lightest[component] === -1) {
        touched[touchedCount] = component
        touchedCount += 1
        lightest[component] = edge
      } else if (order.before(edgeId[edge], edgeId[lightest[component]])) {
        lightest[component] = edge
      }
    }

    for (let index = 0; index < pendingCount; index += 1) {
      const edge = pending[index]

      offer(find(edgeU[edge]), edge)
      offer(find(edgeV[edge]), edge)
    }

    for (let index = 0; index < touchedCount; index += 1) {
      group[touched[index]] = touched[index]
    }

    for (let index = 0; index < touchedCount; index += 1) {
      const edge = lightest[touched[index]]
      const left = groupRoot(find(edgeU[edge]))
      const right = groupRoot(find(edgeV[edge]))

      if (left !== right) {
        group[left] = right
      }
    }

    for (let index = 0; index < touchedCount; index += 1) {
      const component = touched[index]
      const root = groupRoot(component)

      if (mergedNode[root] === -1) {
        mergedNode[root] = nodeCount
        nodeCount += 1
      }

      parent[nodeOf[component]] = mergedNode[root]
      parentEdge[nodeOf[component]] = edgeId[lightest[component]]
    }

    for (let index = 0; index < touchedCount; index += 1) {
      const component = touched[index]
      const root = groupRoot(component)

      union[component] = root
      nodeOf[root] = mergedNode[root]
      lightest[component] = -1
    }

    for (let index = 0; index < touchedCount; index += 1) {
      mergedNode[touched[index]] = -1
    }

    let kept = 0

    for (let index = 0; index < pendingCount; index += 1) {
      const edge = pending[index]

      if (find(edgeU[edge]) !== find(edgeV[edge])) {
        pending[kept] = edge
        kept += 1
      }
    }

    pendingCount = kept
  }

  const depth = new Int32Array(nodeCount)

  for (let node = nodeCount - 1; node >= 0; node -= 1) {
    if (parent[node] !== -1) {
      depth[node] = depth[parent[node]] + 1
    }
  }

  const queryCount = queryU.length
  const answer = new Int32Array(queryCount)
  const lcaDepth = new Int32Array(queryCount)
  const mask = new Int32Array(nodeCount)
  const queriesStart = new Int32Array(vertexCount + 1)

  for (let query = 0; query < queryCount; query += 1) {
    let left = queryU[query]
    let right = queryV[query]

    if (left === right) {
      answer[query] = EMPTY_PATH
      lcaDepth[query] = -1
      continue
    }

    if (find(left) !== find(right)) {
      answer[query] = NO_PATH
      lcaDepth[query] = -1
      continue
    }

    while (left !== right) {
      left = parent[left]
      right = parent[right]
    }

    lcaDepth[query] = depth[left]
    mask[queryU[query]] |= 1 << depth[left]
    mask[queryV[query]] |= 1 << depth[left]
    queriesStart[queryU[query] + 1] += 1
    queriesStart[queryV[query] + 1] += 1
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    queriesStart[vertex + 1] += queriesStart[vertex]
  }

  const queriesAt = new Int32Array(queriesStart[vertexCount])
  const queryCursor = queriesStart.slice(0, vertexCount)

  for (let query = 0; query < queryCount; query += 1) {
    if (lcaDepth[query] >= 0) {
      queriesAt[queryCursor[queryU[query]]] = 2 * query
      queryCursor[queryU[query]] += 1
      queriesAt[queryCursor[queryV[query]]] = 2 * query + 1
      queryCursor[queryV[query]] += 1
    }
  }

  for (let node = 0; node < nodeCount; node += 1) {
    if (parent[node] !== -1) {
      mask[parent[node]] |= mask[node] & ((1 << depth[parent[node]]) - 1)
    }
  }

  const childStart = new Int32Array(nodeCount + 1)

  for (let node = 0; node < nodeCount; node += 1) {
    if (parent[node] !== -1) {
      childStart[parent[node] + 1] += 1
    }
  }

  for (let node = 0; node < nodeCount; node += 1) {
    childStart[node + 1] += childStart[node]
  }

  const children = new Int32Array(Math.max(0, childStart[nodeCount]))
  const cursor = childStart.slice(0, nodeCount)

  for (let node = 0; node < nodeCount; node += 1) {
    if (parent[node] !== -1) {
      children[cursor[parent[node]]] = node
      cursor[parent[node]] += 1
    }
  }

  const levels = 32
  const heaviest: Int32Array[] = []
  const halfAnswer = new Int32Array(2 * queryCount)
  const stack: number[] = []
  const bits: number[] = []

  for (let node = 0; node < nodeCount; node += 1) {
    if (parent[node] === -1) {
      stack.push(node)
    }
  }

  while (stack.length > 0) {
    const node = stack.pop()!
    const level = depth[node]

    heaviest[level] ??= new Int32Array(levels)

    if (level > 0) {
      const above = heaviest[level - 1]
      const current = heaviest[level]
      const edge = parentEdge[node]

      bits.length = 0

      for (let ancestor = 0; ancestor < level - 1; ancestor += 1) {
        if ((mask[node] >>> ancestor) & 1) {
          bits.push(ancestor)
        }
      }

      let low = 0
      let high = bits.length

      while (low < high) {
        const middle = (low + high) >> 1

        if (order.before(above[bits[middle]], edge)) {
          high = middle
        } else {
          low = middle + 1
        }
      }

      for (let index = 0; index < bits.length; index += 1) {
        current[bits[index]] = index < low ? above[bits[index]] : edge
      }

      current[level - 1] = edge

      if (node < vertexCount) {
        for (let slot = queriesStart[node]; slot < queriesStart[node + 1]; slot += 1) {
          const half = queriesAt[slot]

          halfAnswer[half] = current[lcaDepth[half >> 1]]
        }
      }
    }

    for (let slot = childStart[node]; slot < childStart[node + 1]; slot += 1) {
      stack.push(children[slot])
    }
  }

  for (let query = 0; query < queryCount; query += 1) {
    if (lcaDepth[query] >= 0) {
      answer[query] = order.heavier(halfAnswer[2 * query], halfAnswer[2 * query + 1])
    }
  }

  return answer
}

/** Whether `F≤w(bound)` joins each pair: the path exists and its heaviest edge ranks at or before `bound`. */
export function connectsWithin(maximum: number, bound: number, order: EdgeOrder): boolean {
  if (maximum === EMPTY_PATH) {
    return true
  }

  if (maximum === NO_PATH) {
    return false
  }

  return maximum === bound || order.before(maximum, bound)
}
