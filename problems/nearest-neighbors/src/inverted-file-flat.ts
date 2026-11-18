import { probeClusters, trainCoarse } from './coarse'
import { packedPostings } from './injectables'
import { snapshotCoordinates, squaredDistance, topK } from './search'
import type { CoarseOptions, NearestNeighborIndex, SearchOptions, SearchResult, Vector } from './search'

type FlatKind = 'inverted-file-flat' | 'inverted-file-flat-clustered'
type ScanCluster = (cluster: number, query: Vector, add: (id: number, squaredDistance: number) => void) => number

function flatIndex<K extends FlatKind>(
  kind: K,
  size: number,
  centroids: readonly Vector[],
  scan: ScanCluster,
): NearestNeighborIndex<K> {
  function search(query: Vector, options: SearchOptions): SearchResult {
    const clusters = probeClusters(centroids, query, options)
    if (options.k === 0) return { neighbors: [], candidates: 0 }

    const best = topK(options.k)
    let candidates = 0
    for (const cluster of clusters) candidates += scan(cluster, query, best.add)
    return { neighbors: best.neighbors(), candidates }
  }

  return Object.freeze({ kind, size, search })
}

/**
 * Build an IVF-Flat index with exact vector payloads in input order. A search looks up the original IDs
 * in each probed posting list and computes their squared Euclidean distances against a snapshot of the input.
 * After coarse training, packing takes O(n × d) time and space for n vectors of dimension d.
 *
 * @throws {NearestNeighborsInvalidInputError} With INVALID_VECTORS or INVALID_OPTIONS for invalid training input.
 * @throws {InvertedIndexInvalidInputError} With MAX_CAPACITY_EXCEEDED if the posting lists exceed capacity.
 */
export function invertedFileFlat(
  vectors: readonly Vector[],
  options: CoarseOptions,
): NearestNeighborIndex<'inverted-file-flat'> {
  const { centroids, assignments, dimensions } = trainCoarse(vectors, options)
  const lists = packedPostings(assignments)
  const coordinates = snapshotCoordinates(vectors, dimensions)

  return flatIndex('inverted-file-flat', vectors.length, centroids, (cluster, query, add) => {
    let candidates = 0
    for (const id of lists.postings(cluster)) {
      add(id, squaredDistance(query, coordinates, id * dimensions))
      candidates += 1
    }
    return candidates
  })
}

/**
 * Build an IVF-Flat index with full-precision vector payloads adjacent in cluster order. Each probed cluster
 * takes one contiguous scan. The ID column maps each physical row back to its original input position.
 * After coarse training, packing takes O(n × d) time and space for n vectors of dimension d.
 *
 * @throws {NearestNeighborsInvalidInputError} With INVALID_VECTORS or INVALID_OPTIONS for invalid training input.
 * @throws {InvertedIndexInvalidInputError} With MAX_CAPACITY_EXCEEDED if the posting lists exceed capacity.
 */
export function invertedFileFlatClustered(
  vectors: readonly Vector[],
  options: CoarseOptions,
): NearestNeighborIndex<'inverted-file-flat-clustered'> {
  const { centroids, assignments, dimensions } = trainCoarse(vectors, options)
  const lists = packedPostings(assignments)
  const coordinates = new Float64Array(vectors.length * dimensions)
  const ids = new Uint32Array(vectors.length)
  const offsets = new Uint32Array(centroids.length + 1)
  let row = 0
  for (let cluster = 0; cluster < centroids.length; cluster += 1) {
    for (const id of lists.postings(cluster)) {
      ids[row] = id
      coordinates.set(vectors[id], row * dimensions)
      row += 1
    }
    offsets[cluster + 1] = row
  }

  return flatIndex('inverted-file-flat-clustered', vectors.length, centroids, (cluster, query, add) => {
    const start = offsets[cluster]
    const end = offsets[cluster + 1]
    for (let position = start; position < end; position += 1) {
      add(ids[position], squaredDistance(query, coordinates, position * dimensions))
    }
    return end - start
  })
}
