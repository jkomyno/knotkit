import type { Graph } from './graph'
import { boruvkaStep, withoutSelfLoops } from './internal/boruvka-step'
import { edgeOrder } from './internal/edge-order'
import { assertHasVertices, graphEdgeList, spanningResult } from './internal/spanning-result'
import type { MstResult } from './mst-result'

/** What one {@link boruvka} run did. */
export interface BoruvkaStats {
  /** Weight comparisons, under the weight-then-index order. */
  readonly comparisons: number
  /** Phases until no edge was left between components. */
  readonly phases: number
}

/** Options {@link boruvka} accepts. */
export interface BoruvkaOptions {
  /** Receives the run's counters once the tree is found. */
  readonly onStats?: (stats: BoruvkaStats) => void
}

/**
 * Compute a minimum spanning tree with Borůvka's algorithm: every phase, each
 * component takes its lightest outgoing edge and the components it joins
 * contract into one.
 *
 * Each phase at least halves the number of components, so it runs in
 * `O(m log n)` with `O(m)` comparisons per phase. Ties are broken by edge
 * index, the order every comparison-model solver here shares.
 *
 * Does not mutate `graph`.
 *
 * @throws {MstInvalidInputError} With code `EMPTY_GRAPH` when the graph has
 * no vertices, or `DISCONNECTED_GRAPH` when it has more than one component.
 */
export function boruvka(graph: Graph, options: BoruvkaOptions = {}): MstResult {
  assertHasVertices(graph)

  const order = edgeOrder(graph.edgeW)
  const forest: number[] = []

  let remaining = withoutSelfLoops(graphEdgeList(graph))
  let phases = 0

  while (remaining.u.length > 0) {
    remaining = boruvkaStep(remaining, order, forest)
    phases += 1
  }

  options.onStats?.({ comparisons: order.comparisons(), phases })

  return spanningResult(graph, forest)
}
