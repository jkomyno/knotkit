import type { DisjointSet } from '@knotkit/disjoint-set'

/** Build a disjoint set over the dense range `0..vertexCount - 1`. */
export type DisjointSetFactory = (vertexCount: number) => DisjointSet<number>
