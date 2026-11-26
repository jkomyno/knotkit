import { clusterRows, probeClusters } from '../../src/coarse'
import { assertResidentBudget, type DiskOptions, recordCoordinates, writeVectorRecords } from '../../src/record-file'
import { squaredDistance, topK, type Vector } from '../../src/search'
import type { CoarseOptions, DiskSearchResult, NeighborCount } from '../../src/index'

interface DiskIvfFlat extends AsyncDisposable {
  readonly residentBytes: number
  readonly cacheBytes: number
  readonly fileBytes: number
  readonly search: (query: Vector, k: NeighborCount, probes: number) => Promise<DiskSearchResult>
}

export async function diskIvfFlat(
  vectors: readonly Vector[],
  options: CoarseOptions & DiskOptions,
): Promise<DiskIvfFlat> {
  const { centroids, dimensions, ids, offsets } = clusterRows(vectors, options)
  const residentBytes =
    ids.byteLength + offsets.byteLength + centroids.length * dimensions * Float64Array.BYTES_PER_ELEMENT

  assertResidentBudget(residentBytes, options.ramBudgetBytes)
  const file = await writeVectorRecords(vectors, dimensions, ids, options, residentBytes)

  function search(query: Vector, k: NeighborCount, probes: number): Promise<DiskSearchResult> {
    const clusters = probeClusters(centroids, query, { k, probes })
    const rows: number[] = []

    for (const cluster of clusters) {
      for (let row = offsets[cluster]; row < offsets[cluster + 1]; row += 1) {
        rows.push(row)
      }
    }

    return file.read(async (reader) => {
      const best = topK(k)

      await reader.visit(rows, (row, bytes, offset) => {
        best.add(ids[row], squaredDistance(query, recordCoordinates(bytes, offset, dimensions)))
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
