import type { Adjacency } from './graph'
import { type RowReader, viewOf } from './internal/storage'
import { failDirection } from './internal/validation'

/**
 * A topological order, or the directed cycle that rules one out. Exactly one of
 * the two answers holds, and `acyclic` says which.
 */
export type TopologicalOrderResult =
  | {
      readonly acyclic: true
      /** Every vertex, each after all of its predecessors. */
      readonly order: Int32Array
    }
  | {
      readonly acyclic: false
      /** The vertices of one directed cycle in walk order: each has an edge to the next, and the last to the first. */
      readonly cycle: Int32Array
    }

/**
 * Order the vertices so every edge points forward, or return one directed
 * cycle that makes that impossible. `O(n + m)` on `compressed-sparse-row`
 * and `adjacency-list`; it walks every row twice, so an `adjacency-matrix`
 * costs `O(n² / 32 + m)` unweighted and `O(n²)` weighted.
 *
 * Kahn's algorithm, starting from the vertices with no predecessor in
 * ascending id and taking them first in, first out, so the order is the same on
 * every layout. A cycle is an answer, not a failure: the result says which one
 * it holds. A self-loop is a cycle of one vertex.
 *
 * @throws {GraphInvalidInputError} With code `DIRECTED_GRAPH_REQUIRED` for an undirected graph, where every
 * edge would be a cycle of two vertices; or, from a hand-written `adjacency`, `INVALID_VERTEX` or `INVALID_WEIGHT`
 * for a neighbor or weight it reports, and `INVALID_VERTEX_COUNT` or `INVALID_FLAG` when it misstates its shape.
 *
 * @example
 * ```ts
 * const result = topologicalOrder(dependencies)
 * if (result.acyclic) build(result.order)
 * else report(result.cycle)
 * ```
 */
export function topologicalOrder(adjacency: Adjacency): TopologicalOrderResult {
  const operation = 'topologicalOrder'
  const { vertexCount, directed, reader } = viewOf(adjacency, operation)

  if (!directed) {
    failDirection('directed', operation)
  }

  const pending = new Int32Array(vertexCount)

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    reader.load(vertex)
    const { targets, end } = reader

    for (let index = reader.start; index < end; index += 1) {
      pending[targets[index]] += 1
    }
  }

  const order = new Int32Array(vertexCount)

  let tail = 0

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (pending[vertex] === 0) {
      order[tail] = vertex
      tail += 1
    }
  }

  for (let head = 0; head < tail; head += 1) {
    reader.load(order[head])
    const { targets, end } = reader

    for (let index = reader.start; index < end; index += 1) {
      const neighbor = targets[index]

      pending[neighbor] -= 1

      if (pending[neighbor] === 0) {
        order[tail] = neighbor
        tail += 1
      }
    }
  }

  if (tail === vertexCount) {
    return { acyclic: true, order }
  }

  return { acyclic: false, cycle: findCycle(reader, vertexCount, pending) }
}

const UNSEEN = 0
const ON_PATH = 1
const DONE = 2

/**
 * Find one cycle among the vertices Kahn's algorithm left with `pending > 0`.
 *
 * Every edge out of a remaining vertex leads to another remaining vertex, so an
 * iterative depth-first walk restricted to them finds a back edge from some
 * root. Rows are copied per frame because the reader holds one row at a time.
 */
function findCycle(reader: RowReader, vertexCount: number, pending: Int32Array): Int32Array {
  const state = new Uint8Array(vertexCount)
  const path: number[] = []
  const rows: Int32Array[] = []
  const positions: number[] = []
  const enter = (vertex: number): void => {
    state[vertex] = ON_PATH
    reader.load(vertex)
    path.push(vertex)
    rows.push(reader.targets.slice(reader.start, reader.end))
    positions.push(0)
  }

  for (let root = 0; root < vertexCount; root += 1) {
    if (pending[root] === 0 || state[root] !== UNSEEN) {
      continue
    }

    enter(root)

    while (path.length > 0) {
      const depth = path.length - 1
      const row = rows[depth]

      if (positions[depth] === row.length) {
        state[path[depth]] = DONE
        path.pop()
        rows.pop()
        positions.pop()
        continue
      }

      const neighbor = row[positions[depth]]

      positions[depth] += 1

      if (pending[neighbor] === 0 || state[neighbor] === DONE) {
        continue
      }

      if (state[neighbor] === ON_PATH) {
        return Int32Array.from(path.slice(path.lastIndexOf(neighbor)))
      }

      enter(neighbor)
    }
  }

  // Unreachable: Kahn's algorithm leaves vertices behind only when a cycle runs through them.
  return new Int32Array(0)
}
