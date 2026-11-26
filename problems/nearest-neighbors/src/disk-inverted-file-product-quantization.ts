import { clusterRows, probeClusters } from './coarse'
import type { DiskSearchResult } from './disk-ann'
import { invalidOptions } from './errors'
import type { ProductQuantizationOptions } from './inverted-file-product-quantization'
import type { NeighborCount } from './neighbor-count'
import { type ProductCodes, trainProductCodes } from './product-codes'
import { type DiskOptions, assertResidentBudget, recordCoordinates, writeVectorRecords } from './record-file'
import { type Vector, squaredDistance, topK } from './search'
import { assertVector, minimumSearchWidth } from './validation'

const DEFAULT_FILTERED_RERANK = 64

interface DiskProductQuantizationSearchBase {
  readonly k: NeighborCount
  /** Maximum number of full-precision rows to score. Must cover k up to the candidate count. */
  readonly rerank?: number
}

export type DiskProductQuantizationSearchOptions = DiskProductQuantizationSearchBase &
  (
    | {
        /** Number of nearest coarse clusters to search. */
        readonly probes: number
        readonly eligibleIds?: never
      }
    | {
        /** Zero-based original vector IDs. Repeated IDs count once. */
        readonly eligibleIds: Iterable<number>
        readonly probes?: never
      }
  )

export interface DiskProductQuantizationSearchResult extends DiskSearchResult {
  /** Number of residual PQ codes scored. Zero for an exact restricted scan. */
  readonly quantizedCandidates: number
}

export interface DiskProductQuantizationIndex extends AsyncDisposable {
  readonly size: number
  /** Maximum resident numeric data and file cache combined. */
  readonly residentBytes: number
  readonly cacheBytes: number
  readonly fileBytes: number
  /**
   * Rank the shortlist at full precision. Eligible IDs bypass coarse probing.
   * A filtered search scores all matching rows exactly when they fit the rerank budget.
   * @throws {NearestNeighborsInvalidInputError} With INVALID_QUERY, INVALID_OPTIONS, INDEX_CLOSED, or INCOMPLETE_IO.
   */
  readonly search: (
    query: Vector,
    options: DiskProductQuantizationSearchOptions,
  ) => Promise<DiskProductQuantizationSearchResult>
  /** Finish outstanding searches, close the file, and remove its temporary directory. */
  readonly close: () => Promise<void>
}

interface Shortlist {
  readonly rows: readonly number[]
  readonly quantizedCandidates: number
}

/**
 * Build a static disk-backed IVF-PQ index. Exact vectors occupy cluster-ordered file records.
 * Codes, codebooks, centroids, and the row lookup stay in memory.
 * The factory owns its temporary file until close() or async disposal. Filesystem failures propagate.
 * @throws {NearestNeighborsInvalidInputError} With INVALID_VECTORS, INVALID_OPTIONS, or INCOMPLETE_IO.
 * @throws {InvertedIndexInvalidInputError} With MAX_CAPACITY_EXCEEDED when the postings exceed capacity.
 */
export async function diskInvertedFileProductQuantization(
  vectors: readonly Vector[],
  options: ProductQuantizationOptions & DiskOptions,
): Promise<DiskProductQuantizationIndex> {
  const size = vectors.length
  const { dimensions, iterations, centroids, assignments, ids, offsets } = clusterRows(vectors, options)
  const codes = trainProductCodes(
    vectors,
    dimensions,
    options.subquantizers,
    options.codewords,
    iterations,
    (id) => centroids[assignments[id]],
  )
  const rowsById = new Uint32Array(size)

  for (const [row, id] of ids.entries()) {
    rowsById[id] = row
  }

  const residentBytes =
    ids.byteLength +
    offsets.byteLength +
    rowsById.byteLength +
    centroids.length * dimensions * Float64Array.BYTES_PER_ELEMENT +
    codes.byteLength

  assertResidentBudget(residentBytes, options.ramBudgetBytes)
  const file = await writeVectorRecords(vectors, dimensions, ids, options, residentBytes)

  function shortlistProbed(
    query: Vector,
    {
      k,
      probes,
      rerank = minimumSearchWidth(k, size),
    }: DiskProductQuantizationSearchBase & { readonly probes: number },
  ): Shortlist {
    const clusters = probeClusters(centroids, query, { k, probes })

    assertRerank(rerank, k, size)
    const best = topK(rerank)

    let quantizedCandidates = 0

    for (const cluster of clusters) {
      const score = codes.scorer(query, centroids[cluster])

      for (let row = offsets[cluster]; row < offsets[cluster + 1]; row += 1) {
        best.add(ids[row], score(ids[row]))
        quantizedCandidates += 1
      }
    }

    return { rows: best.neighbors().map(({ id }) => rowsById[id]), quantizedCandidates }
  }

  function shortlistEligible(
    query: Vector,
    {
      k,
      eligibleIds,
      rerank = Math.max(DEFAULT_FILTERED_RERANK, minimumSearchWidth(k, size)),
    }: DiskProductQuantizationSearchBase & { readonly eligibleIds: Iterable<number> },
  ): Shortlist {
    const matches = new Set<number>()

    for (const id of eligibleIds) {
      if (!Number.isSafeInteger(id) || id < 0 || id >= size) {
        throw invalidOptions('eligibleIds must contain indices into the original vectors')
      }

      matches.add(id)
    }

    assertRerank(rerank, k, matches.size)

    if (k === 0) {
      return { rows: [], quantizedCandidates: 0 }
    }

    if (matches.size <= rerank) {
      return { rows: Array.from(matches, (id) => rowsById[id]), quantizedCandidates: 0 }
    }

    const scorers = new Map<number, ReturnType<ProductCodes['scorer']>>()
    const best = topK(rerank)

    for (const id of matches) {
      const cluster = clusterOfRow(offsets, rowsById[id])

      let score = scorers.get(cluster)

      if (score === undefined) {
        score = codes.scorer(query, centroids[cluster])
        scorers.set(cluster, score)
      }

      best.add(id, score(id))
    }

    return { rows: best.neighbors().map(({ id }) => rowsById[id]), quantizedCandidates: matches.size }
  }

  function search(query: Vector, searchOptions: DiskProductQuantizationSearchOptions) {
    return file.read(async (reader) => {
      assertVector(query, dimensions, 'INVALID_QUERY')
      const ownedQuery = Float64Array.from(query)
      const { rows, quantizedCandidates } =
        searchOptions.eligibleIds === undefined
          ? shortlistProbed(ownedQuery, searchOptions)
          : shortlistEligible(ownedQuery, searchOptions)
      const best = topK(searchOptions.k)

      await reader.visit(rows, (row, bytes, offset) => {
        best.add(ids[row], squaredDistance(ownedQuery, recordCoordinates(bytes, offset, dimensions)))
      })
      return { neighbors: best.neighbors(), pageReads: reader.pageReads, candidates: rows.length, quantizedCandidates }
    })
  }

  return Object.freeze({
    size,
    residentBytes: residentBytes + file.cacheBytes,
    cacheBytes: file.cacheBytes,
    fileBytes: file.fileBytes,
    search,
    close: file.close,
    [Symbol.asyncDispose]: file.close,
  })
}

function assertRerank(rerank: number, k: NeighborCount, candidates: number): void {
  if (!Number.isSafeInteger(rerank) || rerank < minimumSearchWidth(k, candidates)) {
    throw invalidOptions('rerank must be a positive safe integer that covers k up to the candidate count')
  }
}

function clusterOfRow(offsets: Uint32Array, row: number): number {
  // Find the last cluster starting at or before this row, skipping empty clusters.
  let low = 0
  let high = offsets.length - 1

  while (low + 1 < high) {
    const middle = low + Math.floor((high - low) / 2)

    if (offsets[middle] <= row) {
      low = middle
    } else {
      high = middle
    }
  }

  return low
}
