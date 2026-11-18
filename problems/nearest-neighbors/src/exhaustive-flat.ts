import { type SearchResult, type Vector, snapshotCoordinates, squaredDistance, topK } from './search'
import { assertK, assertVector, corpusDimensions } from './validation'

export interface ExhaustiveFlat {
  /** Score every row. @throws {NearestNeighborsInvalidInputError} With INVALID_OPTIONS or INVALID_QUERY. */
  readonly search: (query: Vector, k: number) => SearchResult
}

/**
 * Snapshot the corpus for exhaustive squared Euclidean queries.
 * @throws {NearestNeighborsInvalidInputError} With INVALID_VECTORS for an invalid corpus.
 */
export function exhaustiveFlat(vectors: readonly Vector[]): ExhaustiveFlat {
  const dimensions = corpusDimensions(vectors)
  const coordinates = snapshotCoordinates(vectors, dimensions)
  const size = vectors.length
  function search(query: Vector, k: number): SearchResult {
    assertVector(query, dimensions, 'INVALID_QUERY')
    assertK(k)
    if (k === 0) {
      return { neighbors: [], candidates: 0 }
    }
    const best = topK(k)
    for (let id = 0; id < size; id += 1) {
      best.add(id, squaredDistance(query, coordinates, id * dimensions))
    }
    return { neighbors: best.neighbors(), candidates: size }
  }
  return Object.freeze({ search })
}
