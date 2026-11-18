import type { GraphFactory, GraphKind } from '@knotkit/graph'

/**
 * One storage layout this problem sweeps, as the four facts a caller and a
 * fixture need to choose it.
 *
 * The factory is `@knotkit/graph`'s own, unchanged, because a graph factory
 * already takes exactly what a parsed network carries. The two remaining facts
 * are what decides whether a layout can hold a given network at all, so a
 * sweep filters on them instead of on a layout's name.
 *
 * This module declares the contract and imports types only, so the queries
 * and the tests depend on the shape without depending on an implementation.
 */
export interface RoadGraphLayout {
  /** The `kind` the layout reports, which is also `@knotkit/graph`'s name for it. */
  readonly kind: GraphKind
  /** Constructs the graph. */
  readonly build: GraphFactory
  /** Whether the layout stores each copy of a repeated edge as its own edge. */
  readonly holdsParallelEdges: boolean
  /** Largest vertex count the layout can hold when every edge has a weight. */
  readonly maxWeightedVertexCount: number
}

/**
 * The two facts about a network that decide which layouts can hold it.
 *
 * `vertexCount` is the layout's memory bound: a layout that stores one cell per
 * vertex pair needs `8 * vertexCount ** 2` bytes when weighted. `hasParallelEdges`
 * is its storage bound: a layout with one cell per pair has nowhere to put a
 * second copy of the same edge. Neither fact is about which layout is faster,
 * which is what the benchmark measures.
 */
export interface NetworkShape {
  /** Vertices are `0..vertexCount - 1`, the isolated vertex `0` included. */
  readonly vertexCount: number
  /** Whether the edge columns contain the same ordered pair more than once. */
  readonly hasParallelEdges: boolean
}
