import { type DisjointSetFactory, type DisjointSetSnapshot, disjointSet, disjointSetSoA } from 'src'

/** Both factories implement the same contract, so every suite runs against both. */
export const factories: [name: string, create: DisjointSetFactory][] = [
  ['disjointSet', disjointSet],
  ['disjointSetSoA', disjointSetSoA],
]

/** Send a snapshot through JSON, the way a caller persisting one would. */
export const throughJson = <T>(snapshot: DisjointSetSnapshot<T>): DisjointSetSnapshot<T> =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(snapshot)) as DisjointSetSnapshot<T>
