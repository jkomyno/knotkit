import { DEFAULT_ITERATIONS, probeClusters, trainCoarse } from '../../src/coarse'
import { packedPostings } from '../../src/injectables'
import { trainProductCodes } from '../../src/product-codes'
import { assertResidentBudget, type DiskOptions, recordFile } from '../../src/record-file'
import { squaredDistance, topK, type Vector } from '../../src/search'
import type { DiskSearchResult, ProductQuantizationOptions } from '../../src/index'

interface DiskIvf extends AsyncDisposable {
  readonly residentBytes: number
  readonly cacheBytes: number
  readonly fileBytes: number
  readonly search: (query: Vector, k: number, probes: number, rerank?: number) => Promise<DiskSearchResult>
}

export async function diskIvf(
  vectors: readonly Vector[],
  options: ProductQuantizationOptions & DiskOptions,
  compressed: boolean,
): Promise<DiskIvf> {
  const { centroids, dimensions, ids, offsets, rowsById, pq, file, residentBytes } = await prepareIvf(
    vectors,
    options,
    compressed,
  )
  async function search(query: Vector, k: number, probes: number, rerank = k): Promise<DiskSearchResult> {
    const clusters = probeClusters(centroids, query, { k, probes })
    const rows: number[] = []
    const shortlist = topK(rerank)
    for (const c of clusters) {
      const score = pq?.scorer(query, centroids[c])
      for (let position = offsets[c]; position < offsets[c + 1]; position += 1) {
        if (score) shortlist.add(ids[position], score(ids[position]))
        else rows.push(position)
      }
    }
    if (rowsById) for (const hit of shortlist.neighbors()) rows.push(rowsById[hit.id])
    return file.read(async (reader) => {
      const best = topK(k)
      await reader.visit(rows, (r, bytes, offset) => {
        best.add(ids[r], squaredDistance(query, new Float64Array(bytes.buffer, bytes.byteOffset + offset, dimensions)))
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

/** Isolate the training corpus from the closures retained by the serving index. */
async function prepareIvf(
  vectors: readonly Vector[],
  options: ProductQuantizationOptions & DiskOptions,
  compressed: boolean,
) {
  const coarse = trainCoarse(vectors, options)
  const { dimensions } = coarse
  const centroids = coarse.centroids.map((c) => Float64Array.from(c))
  const lists = packedPostings(coarse.assignments)
  const ids = new Uint32Array(vectors.length)
  const offsets = new Uint32Array(centroids.length + 1)
  const rowsById = compressed ? new Uint32Array(ids.length) : undefined
  let row = 0
  for (let c = 0; c < centroids.length; c += 1) {
    for (const id of lists.postings(c)) {
      ids[row] = id
      if (rowsById) rowsById[id] = row
      row += 1
    }
    offsets[c + 1] = row
  }
  const pq = compressed
    ? trainProductCodes(
        vectors,
        dimensions,
        options.subquantizers,
        options.codewords,
        options.iterations ?? DEFAULT_ITERATIONS,
        (id) => centroids[coarse.assignments[id]],
      )
    : undefined
  const residentBytes =
    ids.byteLength +
    offsets.byteLength +
    centroids.length * dimensions * 8 +
    (pq?.byteLength ?? 0) +
    (rowsById?.byteLength ?? 0)
  assertResidentBudget(residentBytes, options.ramBudgetBytes)
  const file = await recordFile(
    ids.length,
    dimensions * 8,
    (r, bytes, offset) => {
      new Float64Array(bytes.buffer, bytes.byteOffset + offset, dimensions).set(vectors[ids[r]])
    },
    options.ramBudgetBytes - residentBytes,
    options.configureFile,
  )
  return { centroids, dimensions, ids, offsets, rowsById, pq, file, residentBytes }
}
