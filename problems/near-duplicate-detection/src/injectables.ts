import {
  type DisjointSetKind,
  indexedDisjointSet,
  objectDisjointSet,
  structOfArraysDisjointSet,
} from '@knotkit/disjoint-set'
import type { DisjointSetFactory } from './injection'

export { invertedIndex as createBandIndex } from '@knotkit/inverted-index'
export { uint32MinHash as createSignature } from '@knotkit/scalar-sketch'

function* indices(count: number): IterableIterator<number> {
  for (let index = 0; index < count; index += 1) {
    yield index
  }
}

/** Disjoint set layouts used for grouping, keyed by their package kinds. */
export const DISJOINT_SET_PRESETS: Readonly<Record<DisjointSetKind, DisjointSetFactory>> = Object.freeze({
  indexed: indexedDisjointSet,
  object: (count: number) => objectDisjointSet(indices(count)),
  'struct-of-arrays': (count: number) => structOfArraysDisjointSet(indices(count)),
})
