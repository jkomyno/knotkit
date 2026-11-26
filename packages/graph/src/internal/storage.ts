import { type StateBridge, stateBridge } from 'knotkit/wire'

import type { Adjacency } from '../graph'
import { assertFlag, assertVertexCount, assertWeight, failVertex, isVertex } from './validation'

/**
 * A cursor over one vertex's row at a time: after `load(vertex)`, the row is
 * `targets[start … end - 1]`, with weights at the same positions, or `1` each
 * when `weights` is `undefined`. `targets` may hold every row, as packed rows
 * and the adjacency list's arena do, so a row is the range and never the whole
 * array.
 *
 * The fields are reassigned on every `load`, so an algorithm reads one row
 * fully before loading the next, and copies a row it must keep. One call per
 * vertex instead of one per neighbor is what keeps the algorithms within reach
 * of a hand-written loop over the raw arrays.
 */
export interface RowReader {
  /**
   * Set when every row is a fixed range of `targets` until the graph changes:
   * row `u` is `targets[starts[u] … ends[u] - 1]`. A loop that runs no caller
   * code between rows can then skip `load`, once one `load` has checked that
   * the graph is unchanged since the cursor was taken.
   */
  readonly ranges?: RowRanges
  targets: Int32Array
  weights: Float64Array | undefined
  start: number
  end: number
  readonly load: (vertex: number) => void
  /**
   * Set when the graph can change: throws `MODIFIED_DURING_ITERATION` when it
   * has since the cursor was taken. An algorithm calls it after caller code
   * runs in the middle of a row, where the next `load` would come too late.
   */
  readonly check?: () => void
}

/** Where every row of a {@link RowReader} sits in its `targets`. */
export interface RowRanges {
  readonly starts: Int32Array
  readonly ends: Int32Array
}

/** The state a factory attaches to the object it returns, for the package's own readers. */
export interface GraphState {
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
export const graphState: StateBridge<GraphState> = stateBridge<GraphState>('knotkit/graph/state@1')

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
    return { vertexCount: adjacency.vertexCount, directed: adjacency.directed, reader: state.reader() }
  }

  const vertexCount = assertVertexCount(adjacency?.vertexCount, operation)
  const directed = assertFlag(adjacency.directed, 'directed', operation)

  return { vertexCount, directed, reader: visitorReader(adjacency, vertexCount, operation) }
}

/**
 * A cursor that fills a scratch row through `forEachNeighbor`, validating each
 * neighbor and weight it is handed before the typed row coerces them.
 */
function visitorReader(adjacency: Adjacency, vertexCount: number, operation: string): RowReader {
  let targets = new Int32Array(16)
  let weights = new Float64Array(16)
  let count = 0
  const visit = (neighbor: number, weight: number): void => {
    if (!isVertex(neighbor, vertexCount)) {
      failVertex(neighbor, vertexCount, operation)
    }

    const checked = assertWeight(weight, operation)

    if (count === targets.length) {
      const nextTargets = new Int32Array(count * 2)
      const nextWeights = new Float64Array(count * 2)

      nextTargets.set(targets)
      nextWeights.set(weights)
      targets = nextTargets
      weights = nextWeights
    }

    targets[count] = neighbor
    weights[count] = checked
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

    if (row[middle] < value) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  return low
}

/** The first position in `row[start … end - 1]` holding a value above `value`. */
export function upperBound(row: Int32Array, start: number, end: number, value: number): number {
  let low = start
  let high = end

  while (low < high) {
    const middle = (low + high) >>> 1

    if (row[middle] <= value) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  return low
}
