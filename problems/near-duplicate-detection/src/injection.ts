import type { DisjointSet } from '@knotkit/disjoint-set'

/** Construct a disjoint set over the dense document indices `0..documentCount - 1`. */
export type DisjointSetFactory = (documentCount: number) => DisjointSet<number>
