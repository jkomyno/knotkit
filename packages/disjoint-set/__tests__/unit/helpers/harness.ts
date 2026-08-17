import { type DisjointSetFactory, type SerializedDisjointSet, disjointSet, disjointSetSoA } from 'src'

/** Both factories implement the same contract, so every suite runs against both. */
export const factories: [name: string, create: DisjointSetFactory][] = [
  ['disjointSet', disjointSet],
  ['disjointSetSoA', disjointSetSoA],
]

/** Send a serialized disjoint set through JSON, the way a caller persisting one would. */
export const throughJson = <T>(serialized: SerializedDisjointSet<T>): SerializedDisjointSet<T> =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(serialized)) as SerializedDisjointSet<T>
