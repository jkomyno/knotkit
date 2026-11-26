import type { Adjacency } from './graph'
import { viewOf } from './internal/storage'
import { failDirection } from './internal/validation'

/** Which component each vertex belongs to, and how many components there are. */
export interface ConnectedComponentsResult {
  /** Number of components; an isolated vertex is a component of its own. */
  readonly count: number
  /** The component label of each vertex, in `0 … count - 1`, numbered in order of each component's smallest vertex. */
  readonly component: Int32Array
}

/**
 * Label the connected components of an undirected graph. `O(n + m)` on
 * `compressed-sparse-row` and `adjacency-list`; it walks every row once, so an
 * `adjacency-matrix` costs `O(n² / 32 + m)` unweighted and `O(n²)` weighted.
 *
 * Labels are assigned by breadth-first search from each unlabelled vertex in
 * ascending id, so vertex `0` is always in component `0` and the labels are
 * the same on every layout.
 *
 * @throws {GraphInvalidInputError} With code `UNDIRECTED_GRAPH_REQUIRED` for a directed graph, whose weak and
 * strong components are different questions; or, from a hand-written `adjacency`, `INVALID_VERTEX` or
 * `INVALID_WEIGHT` for a neighbor or weight it reports, and `INVALID_VERTEX_COUNT` or `INVALID_FLAG` when it
 * misstates its shape.
 *
 * @example
 * ```ts
 * const { count, component } = connectedComponents(graph)
 * component[3] === component[7] // whether 3 and 7 are connected
 * ```
 */
export function connectedComponents(adjacency: Adjacency): ConnectedComponentsResult {
  const operation = 'connectedComponents'
  const { vertexCount, directed, reader } = viewOf(adjacency, operation)

  if (directed) {
    failDirection('undirected', operation)
  }

  const component = new Int32Array(vertexCount).fill(-1)
  const queue = new Int32Array(vertexCount)

  let count = 0

  for (let root = 0; root < vertexCount; root += 1) {
    if (component[root] !== -1) {
      continue
    }

    component[root] = count
    queue[0] = root
    let tail = 1

    for (let head = 0; head < tail; head += 1) {
      reader.load(queue[head])
      const { targets, end } = reader

      for (let index = reader.start; index < end; index += 1) {
        const neighbor = targets[index]

        if (component[neighbor] !== -1) {
          continue
        }

        component[neighbor] = count
        queue[tail] = neighbor
        tail += 1
      }
    }

    count += 1
  }

  return { count, component }
}
