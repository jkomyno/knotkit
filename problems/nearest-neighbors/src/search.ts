import { type NumericVector, uncheckedSquaredEuclideanDistance } from 'knotkit/distance'
import type { NeighborCount } from './neighbor-count'
import { neighborHeap } from './injectables'

/** Coordinates in dimension order. Plain arrays and numerical typed arrays both work. */
export type Vector = NumericVector

// Bind the distance function once for the per-row scoring loops.
export const squaredDistance: typeof uncheckedSquaredEuclideanDistance = uncheckedSquaredEuclideanDistance

export const ENTRY_ID_BYTES: number = Uint32Array.BYTES_PER_ELEMENT

export interface Neighbor {
  /** Zero-based position in the original vector list. */
  readonly id: number
  /** Squared Euclidean distance to the stored vector, or its reconstruction for product quantization. */
  readonly squaredDistance: number
}

export interface SearchOptions {
  /** Maximum number of neighbors to return. Zero requests an empty result. */
  readonly k: NeighborCount
  /** Number of closest coarse centroids to visit, from one through the configured cluster count. */
  readonly probes: number
}

export interface SearchResult {
  /** Ordered by increasing squared distance, then input position. */
  readonly neighbors: readonly Neighbor[]
  /** Number of distinct corpus vectors or codes scored. Includes HNSW routing vertices and excludes IVF centroids. */
  readonly candidates: number
}

export interface CoarseOptions {
  /** Number of coarse centroids. At most one per input record. */
  readonly clusters: number
  /** Maximum Lloyd updates per codebook, including coarse clustering. Defaults to 12. */
  readonly iterations?: number
}

export interface NearestNeighborIndex<K extends string> {
  readonly kind: K
  readonly size: number
  /**
   * Search the built index with caller-selected probe and result budgets.
   * @throws {NearestNeighborsInvalidInputError} With INVALID_OPTIONS or INVALID_QUERY.
   */
  readonly search: (query: Vector, options: SearchOptions) => SearchResult
}

export function snapshotCoordinates(vectors: readonly Vector[], dimensions: number): Float64Array {
  const coordinates = new Float64Array(vectors.length * dimensions)

  for (let id = 0; id < vectors.length; id += 1) {
    coordinates.set(vectors[id], id * dimensions)
  }

  return coordinates
}

export function topK(k: number): { add: (id: number, squaredDistance: number) => void; neighbors: () => Neighbor[] } {
  const heap = neighborHeap()

  function add(id: number, distance: number): void {
    if (heap.size < k) {
      heap.push({ id, squaredDistance: distance })
      return
    }

    if (k === 0) {
      return
    }

    const worst = heap.peek()

    if (distance > worst.squaredDistance || (distance === worst.squaredDistance && id >= worst.id)) {
      return
    }

    heap.replaceRoot({ id, squaredDistance: distance })
  }

  function neighbors(): Neighbor[] {
    const results: Neighbor[] = []

    for (let i = heap.size - 1; i >= 0; i -= 1) {
      results[i] = heap.pop()
    }

    return results
  }

  return { add, neighbors }
}
