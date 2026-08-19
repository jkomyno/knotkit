import type { DisjointSet } from '@knotkit/disjoint-set'
import type { Order, PriorityQueue } from '@knotkit/heap'

/**
 * Constructor-shaped dependency for {@link prim}: anything that builds an
 * indexed min priority queue keyed by edge weight and holding vertex ids.
 *
 * Deliberately monomorphic. MST fixes both type parameters — keys are edge
 * weights, values are vertex ids, both `number` — so a generic function
 * *type* passed around as a value would buy genericity nothing exercises
 * while forcing every preset to carry an explicit annotation to satisfy
 * `isolatedDeclarations`.
 *
 * `entries` is optional but the solvers always supply it: bulk construction
 * lets an implementation Floyd-heapify in O(n) instead of paying n sift-ups.
 *
 * This module declares contracts only and imports nothing concrete, so a
 * solver can depend on the shape without depending on any implementation.
 * `./injectables` is the single module that names concrete structures.
 */
export type PriorityQueueFactory = (
  order: Order<number>,
  entries?: Iterable<readonly [number, number]>,
) => PriorityQueue<number, number>

/**
 * Constructor-shaped dependency for {@link kruskal}: anything that builds a
 * disjoint set over the dense vertex range `0..vertexCount - 1`.
 *
 * Monomorphic for the same reason as {@link PriorityQueueFactory}, and
 * count-shaped rather than iterable-shaped because every MST caller has a
 * vertex count and no interesting element type. `indexedDisjointSet` already
 * has this signature; `disjointSet` and `disjointSetSoA` take an
 * `Iterable<T>`, and `./injectables` absorbs that difference.
 *
 * Note this shadows the `DisjointSetFactory` name `@knotkit/disjoint-set`
 * exports for its own iterable-shaped factories. The two are different
 * contracts and this package never imports the upstream one.
 */
export type DisjointSetFactory = (vertexCount: number) => DisjointSet<number>
