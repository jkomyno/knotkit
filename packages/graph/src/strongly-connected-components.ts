import type { Adjacency } from './graph'
import { viewOf } from './internal/storage'
import { allocate, failDirection } from './internal/validation'

/** The strongly connected component of each vertex, and the number of components. */
export interface StronglyConnectedComponentsResult {
  /** Number of components, including isolated vertices. */
  readonly count: number
  /** The label of each vertex in `0 … count - 1`. An edge between components points from a smaller label to a larger one. */
  readonly component: Int32Array
}

/**
 * Group the vertices of a directed graph by mutual reachability. Component labels
 * form a topological order: visiting components in label order follows the
 * direction of every edge between components. Weights do not affect membership.
 * For the same ordered neighbor rows, the result is deterministic across layouts.
 *
 * Iterative Tarjan's algorithm walks each row once. Time is `O(n + m)` on
 * compressed sparse rows and adjacency lists, `O(n² / 32 + m)` on an unweighted
 * adjacency matrix and `O(n²)` on a weighted one. Workspace is `O(n)` for layouts
 * with stable row ranges. Matrix and hand-written adjacencies can also retain up
 * to `O(m)` copied targets on the current depth-first path.
 *
 * @throws {GraphInvalidInputError} With code `DIRECTED_GRAPH_REQUIRED` for an undirected graph,
 * `MAX_CAPACITY_EXCEEDED` when the solver cannot allocate its arrays or save a neighbor row,
 * `MODIFIED_DURING_ITERATION` if a mutable graph changed after its reader was acquired, or
 * `INVALID_VERTEX_COUNT`, `INVALID_FLAG`,
 * `INVALID_VERTEX`, or `INVALID_WEIGHT` for invalid hand-written adjacency.
 *
 * @example
 * ```ts
 * const { component } = stronglyConnectedComponents(dependencies)
 * component[3] === component[7] // whether the two vertices can reach each other
 * ```
 */
export function stronglyConnectedComponents(adjacency: Adjacency): StronglyConnectedComponentsResult {
  const operation = 'stronglyConnectedComponents'
  const { vertexCount, directed, reader } = viewOf(adjacency, operation)

  if (!directed) {
    failDirection('directed', operation)
  }

  const { ranges } = reader
  const { component, discovered, lowLink, active, path, nextEdge } = allocate(
    () => ({
      component: new Int32Array(vertexCount).fill(-1),
      discovered: new Int32Array(vertexCount).fill(-1),
      lowLink: new Int32Array(vertexCount),
      active: new Int32Array(vertexCount),
      path: new Int32Array(vertexCount),
      nextEdge: new Int32Array(vertexCount),
    }),
    operation,
  )
  const copiedRows: Int32Array[] = []

  let depth = -1
  let activeCount = 0
  let nextDiscovery = 0
  let count = 0

  function enter(vertex: number): void {
    discovered[vertex] = nextDiscovery
    lowLink[vertex] = nextDiscovery
    nextDiscovery += 1
    active[activeCount] = vertex
    activeCount += 1

    depth += 1
    path[depth] = vertex

    if (ranges !== undefined) {
      nextEdge[depth] = ranges.starts[vertex]
    } else {
      reader.load(vertex)
      const targets = allocate(() => reader.targets.slice(reader.start, reader.end), operation)

      copiedRows.push(targets)
      nextEdge[depth] = 0
    }
  }

  reader.check?.()

  for (let root = 0; root < vertexCount; root += 1) {
    if (discovered[root] !== -1) {
      continue
    }

    enter(root)

    while (depth >= 0) {
      const frame = depth
      const vertex = path[frame]
      const targets = copiedRows[frame] ?? reader.targets
      const end = ranges?.ends[vertex] ?? targets.length

      for (let edge = nextEdge[frame]; edge < end; edge += 1) {
        const neighbor = targets[edge]
        const discovery = discovered[neighbor]

        if (discovery === -1) {
          nextEdge[frame] = edge + 1
          enter(neighbor)
          break
        }

        const neighborIsActive = component[neighbor] === -1

        if (neighborIsActive && discovery < lowLink[vertex]) {
          lowLink[vertex] = discovery
        }
      }

      if (depth !== frame) {
        continue
      }

      const lowest = lowLink[vertex]

      if (lowest === discovered[vertex]) {
        let member: number

        do {
          activeCount -= 1
          member = active[activeCount]
          component[member] = count
        } while (member !== vertex)

        count += 1
      }

      if (ranges === undefined) {
        copiedRows.pop()
      }

      depth -= 1

      if (depth >= 0) {
        const parent = path[depth]

        lowLink[parent] = Math.min(lowLink[parent], lowest)
      }
    }
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    component[vertex] = count - 1 - component[vertex]
  }

  return { count, component }
}
