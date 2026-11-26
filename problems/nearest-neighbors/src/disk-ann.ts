import type { NeighborCount } from './neighbor-count'
import { resolveIterations } from './coarse'
import { invalidOptions } from './errors'
import { trainProductCodes } from './product-codes'
import { type DiskOptions, type RecordFile, assertResidentBudget, recordCoordinates, recordFile } from './record-file'
import { ENTRY_ID_BYTES, snapshotCoordinates, squaredDistance, topK, type Neighbor, type Vector } from './search'
import { assertVector, corpusDimensions, defaultSearchWidth, minimumSearchWidth } from './validation'
import { assertVamanaOptions, buildVamana, frontier, type VamanaOptions } from './vamana'

const COORDINATE_BYTES = Float64Array.BYTES_PER_ELEMENT
const LINK_BYTES = Uint32Array.BYTES_PER_ELEMENT

export interface DiskAnnOptions extends DiskOptions, Partial<VamanaOptions> {
  readonly subquantizers?: number
  readonly codewords?: number
  readonly iterations?: number
}

export interface DiskAnnSearchOptions {
  readonly k: NeighborCount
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
  const iterations = resolveIterations(options.iterations)
  const degree = options.degree ?? Math.min(16, size)
  const vamana: VamanaOptions = {
    degree,
    buildWidth: options.buildWidth ?? Math.max(48, degree),
    alpha: options.alpha ?? 1.2,
    seed: options.seed ?? 0,
  }

  assertVamanaOptions(vamana)
  const subquantizers = options.subquantizers ?? (dimensions % 4 === 0 ? 4 : 1)
  const codes = trainProductCodes(
    vectors,
    dimensions,
    subquantizers,
    options.codewords ?? Math.min(16, size),
    iterations,
  )
  const residentBytes = codes.byteLength + ENTRY_ID_BYTES

  assertResidentBudget(residentBytes, options.ramBudgetBytes)
  const { graph, entry } = buildVamana(vectors, vamana)
  const file = await writeGraph(vectors, graph, dimensions, degree, options, residentBytes)

  function search(
    query: Vector,
    { k, searchWidth = defaultSearchWidth(k, size), beamWidth = Math.min(4, searchWidth) }: DiskAnnSearchOptions,
  ): Promise<DiskSearchResult> {
    return file.read(async (reader) => {
      assertVector(query, dimensions, 'INVALID_QUERY')

      if (
        !Number.isSafeInteger(searchWidth) ||
        searchWidth < minimumSearchWidth(k, size) ||
        !Number.isSafeInteger(beamWidth) ||
        beamWidth < 1 ||
        beamWidth > searchWidth
      ) {
        throw invalidOptions('searchWidth must cover k (up to corpus size), with 1 <= beamWidth <= searchWidth')
      }

      const best = topK(k)

      let candidates = 0

      if (k > 0) {
        const ownedQuery = Float64Array.from(query)
        const queue = frontier(searchWidth, codes.scorer(ownedQuery))

        queue.add(entry)

        for (let batch = queue.take(beamWidth); batch.length; batch = queue.take(beamWidth)) {
          await reader.visit(batch, (id, bytes, offset) => {
            best.add(id, squaredDistance(ownedQuery, recordCoordinates(bytes, offset, dimensions)))
            candidates += 1
            const links = recordLinks(bytes, offset, dimensions)
            const linkCount = links[0]

            for (let i = 0; i < linkCount; i += 1) {
              queue.add(links[i + 1])
            }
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

// Record: [Float64 × dimensions][Uint32 linkCount][Uint32 × linkCount]
function recordLinks(bytes: Uint8Array, offset: number, dimensions: number, words?: number): Uint32Array {
  return new Uint32Array(bytes.buffer, bytes.byteOffset + offset + dimensions * COORDINATE_BYTES, words)
}

function writeGraph(
  vectors: readonly Vector[],
  graph: readonly number[][],
  dimensions: number,
  degree: number,
  options: DiskOptions,
  residentBytes: number,
): Promise<RecordFile> {
  const coordinates = snapshotCoordinates(vectors, dimensions)
  const recordBytes = dimensions * COORDINATE_BYTES + LINK_BYTES * (1 + Math.min(vectors.length - 1, degree))

  return recordFile(
    {
      count: vectors.length,
      recordBytes,
      writeRow: (id, bytes, offset) => {
        recordCoordinates(bytes, offset, dimensions).set(coordinates.subarray(id * dimensions, (id + 1) * dimensions))
        const links = graph[id]
        const words = recordLinks(bytes, offset, dimensions, 1 + links.length)

        words[0] = links.length
        words.set(links, 1)
      },
    },
    options,
    residentBytes,
  )
}
