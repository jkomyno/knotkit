import { assertIterations, DEFAULT_ITERATIONS } from './coarse'
import { invalidOptions } from './errors'
import { trainProductCodes } from './product-codes'
import { type DiskOptions, type RecordFile, assertResidentBudget, recordFile } from './record-file'
import { snapshotCoordinates, squaredDistance, topK, type Neighbor, type Vector } from './search'
import { assertK, assertVector, corpusDimensions } from './validation'
import { buildVamana, frontier, type VamanaOptions } from './vamana'

export interface DiskAnnOptions extends DiskOptions, Partial<VamanaOptions> {
  readonly subquantizers?: number
  readonly codewords?: number
  readonly iterations?: number
}

export interface DiskAnnSearchOptions {
  readonly k: number
  /** Maximum PQ-ranked frontier size L. Must cover the requested result count (up to corpus size). */
  readonly searchWidth?: number
  /** Up to this many unexpanded candidates selected from each frontier. */
  readonly beamWidth?: number
}

export interface DiskSearchResult {
  readonly neighbors: readonly Neighbor[]
  /** Completed 4 KiB units requested from the file, counting repeated reads. */
  readonly pageReads: number
  /** Full-precision records scored. */
  readonly candidates: number
}

export interface DiskAnnIndex extends AsyncDisposable {
  readonly size: number
  /** Maximum resident numeric data and file cache combined. */
  readonly residentBytes: number
  readonly cacheBytes: number
  readonly fileBytes: number
  /**
   * Return exact scores for neighbors found by the approximate traversal.
   * @throws {NearestNeighborsInvalidInputError} With INVALID_QUERY, INVALID_OPTIONS, INDEX_CLOSED, or INCOMPLETE_IO.
   */
  readonly search: (query: Vector, options: DiskAnnSearchOptions) => Promise<DiskSearchResult>
  /** Finish outstanding searches, close the file, and remove its temporary directory. */
  readonly close: () => Promise<void>
}

/**
 * Build a static disk-backed Vamana index. Every node stores its exact vector and outgoing edges in the same record.
 * Queries retain the PQ codes and codebooks in RAM and fetch a beam of records at a time.
 * The factory owns its temporary file until close() or async disposal. Filesystem failures propagate.
 * @throws {NearestNeighborsInvalidInputError} With INVALID_VECTORS, INVALID_OPTIONS, or INCOMPLETE_IO.
 */
export async function diskAnn(vectors: readonly Vector[], options: DiskAnnOptions): Promise<DiskAnnIndex> {
  const dimensions = corpusDimensions(vectors)
  const size = vectors.length
  const iterations = options.iterations ?? DEFAULT_ITERATIONS
  assertIterations(iterations)
  const subquantizers = options.subquantizers ?? (dimensions % 4 === 0 ? 4 : 1)
  const codes = trainProductCodes(
    vectors,
    dimensions,
    subquantizers,
    options.codewords ?? Math.min(16, size),
    iterations,
  )
  // PQ arrays plus the single Uint32-sized entry ID. No resident graph or coordinates.
  const residentBytes = codes.byteLength + 4
  assertResidentBudget(residentBytes, options.ramBudgetBytes)
  const degree = options.degree ?? Math.min(16, size)
  const { graph, entry } = buildVamana(vectors, {
    degree,
    buildWidth: options.buildWidth ?? Math.max(48, degree),
    alpha: options.alpha ?? 1.2,
    seed: options.seed ?? 0,
  })
  const file = await writeGraph(vectors, graph, dimensions, degree, options, options.ramBudgetBytes - residentBytes)

  function search(
    query: Vector,
    { k, searchWidth = Math.max(32, Math.min(k, size)), beamWidth = Math.min(4, searchWidth) }: DiskAnnSearchOptions,
  ): Promise<DiskSearchResult> {
    return file.read(async (reader) => {
      assertVector(query, dimensions, 'INVALID_QUERY')
      assertK(k)
      if (
        !Number.isSafeInteger(searchWidth) ||
        searchWidth < Math.max(1, Math.min(k, size)) ||
        !Number.isSafeInteger(beamWidth) ||
        beamWidth < 1 ||
        beamWidth > searchWidth
      ) {
        throw invalidOptions('searchWidth must cover k (up to corpus size), with 1 <= beamWidth <= searchWidth')
      }
      const best = topK(k)
      let candidates = 0
      if (k > 0) {
        // Own the query across asynchronous reads so callers may reuse their input buffer immediately.
        const q = Float64Array.from(query)
        const queue = frontier(searchWidth, codes.scorer(q))
        queue.add(entry)
        for (let batch = queue.take(beamWidth); batch.length; batch = queue.take(beamWidth)) {
          await reader.visit(batch, (id, bytes, offset) => {
            best.add(id, squaredDistance(q, recordCoordinates(bytes, offset, dimensions)))
            candidates += 1
            const links = recordLinks(bytes, offset, dimensions)
            const linkCount = links[0]
            for (let i = 0; i < linkCount; i += 1) queue.add(links[i + 1])
          })
        }
      }
      return { neighbors: best.neighbors(), pageReads: reader.pageReads, candidates }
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

// Record layout: exact Float64 coordinates, then a Uint32 link count followed by that many neighbor IDs.
function recordCoordinates(bytes: Uint8Array, offset: number, dimensions: number): Float64Array {
  return new Float64Array(bytes.buffer, bytes.byteOffset + offset, dimensions)
}

/** Without a word count, the view extends to the end of the buffer. */
function recordLinks(bytes: Uint8Array, offset: number, dimensions: number, words?: number): Uint32Array {
  return new Uint32Array(bytes.buffer, bytes.byteOffset + offset + dimensions * 8, words)
}

function writeGraph(
  vectors: readonly Vector[],
  graph: readonly number[][],
  dimensions: number,
  degree: number,
  options: DiskOptions,
  cacheBudget: number,
): Promise<RecordFile> {
  const coordinatesBytes = dimensions * 8
  const coordinates = snapshotCoordinates(vectors, dimensions)
  const recordBytes = coordinatesBytes + 4 * (1 + Math.min(vectors.length - 1, degree))
  return recordFile(
    vectors.length,
    recordBytes,
    (id, bytes, offset) => {
      recordCoordinates(bytes, offset, dimensions).set(coordinates.subarray(id * dimensions, (id + 1) * dimensions))
      const links = graph[id]
      const words = recordLinks(bytes, offset, dimensions, 1 + links.length)
      words[0] = links.length
      words.set(links, 1)
    },
    cacheBudget,
    options.configureFile,
  )
}
