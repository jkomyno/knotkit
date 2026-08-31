import {
  type DisjointSet,
  type DisjointSetKind,
  indexedDisjointSet,
  objectDisjointSet,
  structOfArraysDisjointSet,
} from '@knotkit/disjoint-set'
import type { DisjointSetFactory } from './injection'

/**
 * The only module in this package that names a concrete knotkit structure.
 * Both solvers take their structure as a {@link DisjointSetFactory}
 * parameter, so swapping a layout never touches an algorithm body, which is
 * the whole point of the benchmark.
 */

/** Lazily yield the dense range `0..count - 1`, for the iterable-shaped disjoint-set factories. */
function* indices(count: number): IterableIterator<number> {
  for (let index = 0; index < count; index += 1) {
    yield index
  }
}

/** Contraction over the dense typed-array disjoint set, with no element-to-index map at all. The default for both solvers. */
export const indexedDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  indexedDisjointSet(vertexCount)

/** Contraction over the one-object-per-element disjoint set, fed the dense vertex range. */
export const objectDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  objectDisjointSet(indices(vertexCount))

/** Contraction over the struct-of-arrays disjoint set, fed the dense vertex range. */
export const structOfArraysDisjointSetFactory: DisjointSetFactory = (vertexCount: number): DisjointSet<number> =>
  structOfArraysDisjointSet(indices(vertexCount))

/**
 * Every disjoint-set layout the solvers are benchmarked across, keyed by the
 * label that identifies the variant in test names and benchmark rows.
 *
 * The property suite, the solver tests, and the benchmark all iterate this
 * table rather than each maintaining its own list, so adding a layout here
 * is what enrolls it everywhere at once.
 *
 * The keys match `DisjointSetKind` exactly, so a benchmark row and the `kind`
 * a restored set reports read the same. `problems/mst` keys its disjoint-set
 * table the same way.
 */
export const DISJOINT_SET_PRESETS: Readonly<Record<DisjointSetKind, DisjointSetFactory>> = Object.freeze({
  indexed: indexedDisjointSetFactory,
  object: objectDisjointSetFactory,
  'struct-of-arrays': structOfArraysDisjointSetFactory,
})
