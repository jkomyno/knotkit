import type { DisjointSet } from '@knotkit/disjoint-set'

/**
 * Constructor-shaped dependency for {@link karger} and {@link kargerStein}:
 * anything that builds a disjoint set over the dense vertex range
 * `0..vertexCount - 1`.
 *
 * Monomorphic on `number` because vertices are dense integers, and
 * count-shaped rather than iterable-shaped because every caller has a vertex
 * count and no interesting element type. `indexedDisjointSet` already has
 * this signature. `disjointSet` and `disjointSetSoA` take an `Iterable<T>`,
 * and `./injectables` absorbs that difference.
 *
 * Note this shadows the `DisjointSetFactory` name `@knotkit/disjoint-set`
 * exports for its own iterable-shaped factories, exactly as
 * `@knotkit/problem-mst` does. The two are different contracts and this
 * package never imports the upstream one.
 *
 * This module declares the contract only and imports nothing concrete, so a
 * solver can depend on the shape without depending on any implementation.
 */
export type DisjointSetFactory = (vertexCount: number) => DisjointSet<number>
