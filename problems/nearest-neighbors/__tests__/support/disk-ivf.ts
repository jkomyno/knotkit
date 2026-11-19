import { clusterOrder, probeClusters, trainCoarse } from '../../src/coarse'
import { packedPostings } from '../../src/injectables'
import { trainProductCodes } from '../../src/product-codes'
import { assertResidentBudget, type DiskOptions, recordCoordinates, recordFile } from '../../src/record-file'
import { squaredDistance, topK, type Vector } from '../../src/search'
import type { DiskSearchResult, NeighborCount, ProductQuantizationOptions } from '../../src/index'

type DiskIvfKind = 'inverted-file-flat' | 'inverted-file-product-quantization'

interface DiskIvf extends AsyncDisposable {
  readonly residentBytes: number
  readonly cacheBytes: number
  readonly fileBytes: number
  readonly search: (query: Vector, k: NeighborCount, probes: number, rerank?: number) => Promise<DiskSearchResult>
}

interface IvfClusters {
  readonly dimensions: number
  readonly iterations: number
  readonly assignments: readonly number[]
  readonly centroids: readonly Float64Array[]
  readonly ids: Uint32Array
  readonly offsets: Uint32Array
}

export function clusterIvf(vectors: readonly Vector[], options: ProductQuantizationOptions): IvfClusters {
  const coarse = trainCoarse(vectors, options)
  const centroids = coarse.centroids.map((c) => Float64Array.from(c))
  const { ids, offsets } = clusterOrder(packedPostings(coarse.assignments), centroids.length, vectors.length)
  return {
    dimensions: coarse.dimensions,
    iterations: coarse.iterations,
    assignments: coarse.assignments,
    centroids,
    ids,
    offsets,
  }
}

export async function diskIvf(
  vectors: readonly Vector[],
  options: ProductQuantizationOptions & DiskOptions,
  kind: DiskIvfKind,
  clusters: IvfClusters = clusterIvf(vectors, options),
): Promise<DiskIvf> {
  const { centroids, dimensions, ids, offsets } = clusters
  const { rowsById, pq, file, residentBytes } = await prepareIvf(vectors, options, kind, clusters)
  async function search(
    query: Vector,
    k: NeighborCount,
    probes: number,
    rerank: number = k,
  ): Promise<DiskSearchResult> {
    const probed = probeClusters(centroids, query, { k, probes })
    const rows: number[] = []
    const shortlist = topK(rerank)
    for (const c of probed) {
      const score = pq?.scorer(query, centroids[c])
      for (let position = offsets[c]; position < offsets[c + 1]; position += 1) {
        if (score) {
          shortlist.add(ids[position], score(ids[position]))
        } else {
          rows.push(position)
        }
      }
    }
    if (rowsById) {
      for (const hit of shortlist.neighbors()) {
        rows.push(rowsById[hit.id])
      }
    }
    return file.read(async (reader) => {
      const best = topK(k)
      await reader.visit(rows, (r, bytes, offset) => {
        best.add(ids[r], squaredDistance(query, recordCoordinates(bytes, offset, dimensions)))
      })
      return { neighbors: best.neighbors(), pageReads: reader.pageReads, candidates: rows.length }
    })
  }
  return {
    residentBytes: residentBytes + file.cacheBytes,
    cacheBytes: file.cacheBytes,
    fileBytes: file.fileBytes,
    search,
    [Symbol.asyncDispose]: file.close,
  }
}

async function prepareIvf(
  vectors: readonly Vector[],
  options: ProductQuantizationOptions & DiskOptions,
  kind: DiskIvfKind,
  { dimensions, iterations, assignments, centroids, ids, offsets }: IvfClusters,
) {
  const compressed = kind === 'inverted-file-product-quantization'
  const rowsById = compressed ? new Uint32Array(ids.length) : undefined
  if (rowsById) {
    for (let row = 0; row < ids.length; row += 1) {
      rowsById[ids[row]] = row
    }
  }
  const pq = compressed
    ? trainProductCodes(
        vectors,
        dimensions,
        options.subquantizers,
        options.codewords,
        iterations,
        (id) => centroids[assignments[id]],
      )
    : undefined
  const residentBytes =
    ids.byteLength +
    offsets.byteLength +
    centroids.length * dimensions * Float64Array.BYTES_PER_ELEMENT +
    (pq?.byteLength ?? 0) +
    (rowsById?.byteLength ?? 0)
  assertResidentBudget(residentBytes, options.ramBudgetBytes)
  const file = await recordFile(
    {
      count: ids.length,
      recordBytes: dimensions * Float64Array.BYTES_PER_ELEMENT,
      writeRow: (r, bytes, offset) => {
        recordCoordinates(bytes, offset, dimensions).set(vectors[ids[r]])
      },
    },
    options,
    residentBytes,
  )
  return { rowsById, pq, file, residentBytes }
}
