import { coarseSettings, probeClusters, trainKMeans } from './coarse'
import { assertProductGeometry, trainProductCodes } from './product-codes'
import { packedPostings } from './injectables'
import {
  topK,
  type CoarseOptions,
  type NearestNeighborIndex,
  type SearchOptions,
  type SearchResult,
  type Vector,
} from './search'

/** Divide each residual into equal-width subspaces and train one shared codebook per subspace. */
export interface ProductQuantizationOptions extends CoarseOptions {
  /** A positive divisor of the vector dimension. Each record retains one byte per subquantizer. */
  readonly subquantizers: number
  /** Entries in each codebook, from one through the smaller of 256 and the training set size. */
  readonly codewords: number
}

/**
 * Train a coarse inverted file and product-quantize the residuals of its vectors.
 * Search ranks the vectors reconstructed from the coarse centroids and codes by
 * squared Euclidean distance. Even probing every cluster can yield approximate scores.
 * Retained vector codes occupy one byte per record per subquantizer, plus the
 * centroids, codebooks and posting lists. Training leaves the inputs untouched.
 *
 * @throws {NearestNeighborsInvalidInputError} With `INVALID_VECTORS` for invalid training data or
 * `INVALID_OPTIONS` for invalid clustering or quantization parameters.
 * @throws {InvertedIndexInvalidInputError} With `MAX_CAPACITY_EXCEEDED` when the postings exceed capacity.
 */
export function invertedFileProductQuantization(
  vectors: readonly Vector[],
  options: ProductQuantizationOptions,
): NearestNeighborIndex<'inverted-file-product-quantization'> {
  const { subquantizers, codewords } = options
  const size = vectors.length
  const { dimensions, clusters: clusterCount, iterations } = coarseSettings(vectors, options)

  assertProductGeometry(dimensions, subquantizers, codewords, size)
  const { assignments, centroids } = trainKMeans(vectors, clusterCount, iterations)
  const codes = trainProductCodes(
    vectors,
    dimensions,
    subquantizers,
    codewords,
    iterations,
    (id) => centroids[assignments[id]],
  )
  const postings = packedPostings(assignments)

  function search(query: Vector, searchOptions: SearchOptions): SearchResult {
    const clusters = probeClusters(centroids, query, searchOptions)

    if (searchOptions.k === 0) {
      return { neighbors: [], candidates: 0 }
    }

    const best = topK(searchOptions.k)

    let candidates = 0

    for (const cluster of clusters) {
      const score = codes.scorer(query, centroids[cluster])

      for (const id of postings.postings(cluster)) {
        candidates += 1
        best.add(id, score(id))
      }
    }

    return { neighbors: best.neighbors(), candidates }
  }

  return Object.freeze({ kind: 'inverted-file-product-quantization', size, search })
}
