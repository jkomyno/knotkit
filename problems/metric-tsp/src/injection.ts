import type { Graph, GraphFactory } from '@knotkit/graph'

/**
 * Constructor-shaped dependency for {@link metricTspInstance}: anything that
 * builds a graph from a {@link GraphOptions} record.
 *
 * The instance builds one complete, undirected, weighted graph from its
 * distance table, so a solver that walks neighbors reads the layout the caller
 * chose. Every entry of `@knotkit/graph`'s `GRAPH_LAYOUTS` has this signature.
 *
 * This module declares contracts only and imports no value, so an algorithm
 * can depend on the shape without depending on any implementation.
 * `./injectables` is the single module that names concrete structures.
 */
export type DistanceGraphFactory = GraphFactory

export type { Graph, GraphFactory }
