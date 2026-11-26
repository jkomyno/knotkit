import { distanceTable } from './internal/distance-table'
import { tourResult } from './internal/tour-result'
import type { MetricTspInstance } from './instance'
import type { TourResult } from './tour'

/**
 * A walk result that also reports the weight of the spanning tree it was built
 * from.
 *
 * The MST weight is the standard lower bound on the shortest tour, so a caller
 * can state its own optimality gap from one call: the returned tour is within
 * `length / mstWeight` of the optimum, and at most twice it when the stored
 * distances satisfy the triangle inequality.
 */
export interface MstWalkResult extends TourResult {
  /** Weight of the minimum spanning tree the preorder walk shortcuts. */
  readonly mstWeight: number
}

/**
 * The MST-based 2-approximation: Prim's minimum spanning tree over the complete
 * distance graph, then a preorder walk of that tree.
 *
 * Prim reads one vertex's row per step through `graph.forEachNeighbor`, so the
 * injected storage layout is what changes between runs and the answer is what
 * does not. The frontier key is a `Float64Array` scanned for its minimum, and a
 * neighbor's key is decreased from inside the visit callback; on a complete
 * graph that costs `O(n²)` visits and needs no priority queue.
 *
 * The preorder walk visits a vertex's children in ascending id, which makes the
 * tour a function of the tree alone. Shortcutting a tree edge walk gives
 * `length <= 2 · mstWeight <= 2 · optimal` when the stored distances satisfy
 * the triangle inequality. Both TSPLIB rules round each edge on its own, which
 * can break that inequality for points closer together than a unit or two, and
 * there the walk can land past twice the optimum. The dataset suite checks the
 * bound against each fixture's known optimum.
 *
 * @throws {GraphInvalidInputError} Only if the injected graph disagrees with the
 * instance about its vertex count; the instance builds both from one table.
 */
export function mstWalk(instance: MetricTspInstance): MstWalkResult {
  const vertexCount = instance.vertexCount
  const graph = instance.graph

  if (vertexCount === 1) {
    return Object.freeze({ ...tourResult(distanceTable(instance), vertexCount, [0]), mstWeight: 0 })
  }

  const inTree = new Uint8Array(vertexCount)
  const key = new Float64Array(vertexCount).fill(Infinity)
  const parent = new Int32Array(vertexCount).fill(-1)

  key[0] = 0
  let mstWeight = 0

  for (let step = 0; step < vertexCount; step += 1) {
    let vertex = 0

    while (inTree[vertex] === 1) {
      vertex += 1
    }

    for (let candidate = vertex + 1; candidate < vertexCount; candidate += 1) {
      if (inTree[candidate] === 0 && key[candidate] < key[vertex]) {
        vertex = candidate
      }
    }

    inTree[vertex] = 1

    if (parent[vertex] !== -1) {
      mstWeight += key[vertex]
    }

    graph.forEachNeighbor(vertex, (neighbor, weight) => {
      if (inTree[neighbor] === 0 && weight < key[neighbor]) {
        key[neighbor] = weight
        parent[neighbor] = vertex
      }
    })
  }

  const children: number[][] = Array.from({ length: vertexCount }, () => [])

  for (let vertex = 1; vertex < vertexCount; vertex += 1) {
    children[parent[vertex]].push(vertex)
  }

  const order: number[] = []
  const stack = new Int32Array(vertexCount)

  let top = 0

  stack[top] = 0
  top += 1

  while (top > 0) {
    top -= 1
    const vertex = stack[top]

    order.push(vertex)

    const vertexChildren = children[vertex]

    for (let index = vertexChildren.length - 1; index >= 0; index -= 1) {
      stack[top] = vertexChildren[index]
      top += 1
    }
  }

  return Object.freeze({ ...tourResult(distanceTable(instance), vertexCount, order), mstWeight })
}
