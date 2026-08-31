import type { DisjointSet } from '@knotkit/disjoint-set'

/**
 * Constructor-shaped dependency for {@link karger} and {@link kargerStein}:
 * anything that builds a disjoint set over the dense vertex range
 * `0..vertexCount - 1`.
 *
 * Monomorphic on `number` because vertices are dense integers, and
 * count-shaped rather than iterable-shaped because every caller has a vertex
 * count and no interesting element type. `indexedDisjointSet` already has
 * this signature. `objectDisjointSet` and `structOfArraysDisjointSet` take an `Iterable<T>`,
 * and `./injectables` absorbs that difference.
 *
 * The problem-local factory takes a vertex count, while the public package's
 * `GrowableDisjointSetFactory` takes elements.
 *
 * This module declares the contract only and imports nothing concrete, so a
 * solver can depend on the shape without depending on any implementation.
 */
export type DisjointSetFactory = (vertexCount: number) => DisjointSet<number>
