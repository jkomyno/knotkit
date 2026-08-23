import { type DisjointSet, disjointSet, disjointSetSoA, indexedDisjointSet } from '@knotkit/disjoint-set'
import type { DisjointSetFactory } from './injection'

function* indices(count: number): IterableIterator<number> {
  for (let index = 0; index < count; index += 1) {
    yield index
  }
}

/** Dense typed-array layout and the default used by both solvers. */
export const indexedDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  indexedDisjointSet(vertexCount)

/** One-object-per-element layout. */
export const objectDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  disjointSet(indices(vertexCount))

/** Generic struct-of-arrays layout. */
export const soaDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  disjointSetSoA(indices(vertexCount))

/** Every disjoint-set layout exercised by tests and benchmarks. */
export const DISJOINT_SET_PRESETS: Readonly<Record<string, DisjointSetFactory>> = Object.freeze({
  indexed: indexedDisjointSetFactory,
  object: objectDisjointSetFactory,
  soa: soaDisjointSetFactory,
})
