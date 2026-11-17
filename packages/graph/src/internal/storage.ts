import { type StateBridge, stateBridge } from '@knotkit/wire'

import type { Adjacency, GraphKind } from '../graph'
import type { GraphShape } from './validation'
import { assertFlag, assertVertexCount, failVertex, isVertex } from './validation'

/**
 * A cursor over one vertex's row at a time: after `load(vertex)`, the row is
 * `targets[start … end - 1]`, with weights at the same positions, or `1` each
 * when `weights` is `undefined`.
 *
 * The fields are reassigned on every `load`, so an algorithm reads one row
 * fully before loading the next, and copies a row it must keep. One call per
 * vertex instead of one per neighbor is what keeps the algorithms within reach
 * of a hand-written loop over the raw arrays.
 */
export interface RowReader {
  /**
   * Set when the storage is packed rows: row `u` is then always
   * `targets[offsets[u] … offsets[u + 1] - 1]`, so a hot loop can skip `load`.
   */
  readonly offsets?: Int32Array
  targets: Int32Array
  weights: Float64Array | undefined
  start: number
  end: number
  readonly load: (vertex: number) => void
}

/** The state a factory attaches to the object it returns, for the package's own readers. */
export interface GraphState {
  readonly kind: GraphKind
  readonly shape: GraphShape
  /** A fresh cursor over the graph's storage. */
  readonly reader: () => RowReader
}

/**
 * The package's one bridge from a graph object to its storage.
 *
 * The public interface carries no storage member, so the algorithms and the
 * serializer reach the arrays through this bridge instead. Structural, not
 * `instanceof`: a graph from a second copy of this package loaded into the same
 * realm is still readable here.
 */
export const graphState: StateBridge<GraphState> = stateBridge<GraphState>('@knotkit/graph/state@1')

/** What an algorithm reads from any {@link Adjacency}, whoever produced it. */
export interface AdjacencyView {
  readonly vertexCount: number
  readonly directed: boolean
  readonly reader: RowReader
}

/**
 * Read a graph this package produced straight from its storage, and any other
 * {@link Adjacency} through its `forEachNeighbor` with one visitor per search.
 */
export function viewOf(adjacency: Adjacency, operation: string): AdjacencyView {
  const state = graphState.stateOf(adjacency)
  if (state !== undefined) {
    return { vertexCount: adjacency.vertexCount, directed: state.shape.directed, reader: state.reader() }
  }

  const vertexCount = assertVertexCount(adjacency?.vertexCount, operation)
  const directed = assertFlag(adjacency.directed, 'directed', operation)
  return { vertexCount, directed, reader: visitorReader(adjacency, vertexCount, operation) }
}

/** A cursor that fills a scratch row through `forEachNeighbor`, validating each neighbor it is handed. */
function visitorReader(adjacency: Adjacency, vertexCount: number, operation: string): RowReader {
  let targets = new Int32Array(16)
  let weights = new Float64Array(16)
  let count = 0
  const visit = (neighbor: number, weight: number): void => {
    if (!isVertex(neighbor, vertexCount)) failVertex(neighbor, vertexCount, operation)
    if (count === targets.length) {
      const nextTargets = new Int32Array(count * 2)
      const nextWeights = new Float64Array(count * 2)
      nextTargets.set(targets)
      nextWeights.set(weights)
      targets = nextTargets
      weights = nextWeights
    }

    targets[count] = neighbor
    weights[count] = weight
    count += 1
  }

  const reader: RowReader = {
    targets,
    weights,
    start: 0,
    end: 0,
    load(vertex) {
      count = 0
      adjacency.forEachNeighbor(vertex, visit)
      reader.targets = targets
      reader.weights = weights
      reader.end = count
    },
  }

  return reader
}

/** The first position in `row[start … end - 1]` holding a value at or above `value`. */
export function lowerBound(row: Int32Array, start: number, end: number, value: number): number {
  let low = start
  let high = end
  while (low < high) {
    const middle = (low + high) >>> 1
    if (row[middle] < value) low = middle + 1
    else high = middle
  }

  return low
}

/** The first position in `row[start … end - 1]` holding a value above `value`. */
export function upperBound(row: Int32Array, start: number, end: number, value: number): number {
  let low = start
  let high = end
  while (low < high) {
    const middle = (low + high) >>> 1
    if (row[middle] <= value) low = middle + 1
    else high = middle
  }

  return low
}
