import { exhaustiveFlat, hnsw, invertedFileFlatClustered, type SearchResult, type Vector } from '../../src/index'
import { type LabeledQueries, searchDataset, siftDirectory } from '../support/search-datasets'
import { K } from '../support/workloads'

type Search = (query: Vector) => SearchResult

const directory = siftDirectory(process.argv)
const { vectors, calibration, heldOut } = searchDataset(directory)
const graph = hnsw(vectors, { degree: 16, buildWidth: 100, seed: 20_261_118 })
const clusters = directory === undefined ? 16 : 32
const ivf = invertedFileFlatClustered(vectors, { clusters, iterations: 6 })
const exact = exhaustiveFlat(vectors)

function measure(search: Search, { queries, truth }: LabeledQueries) {
  let hits = 0
  let candidates = 0
  const times: number[] = []
  for (const [i, query] of queries.entries()) {
    const start = performance.now()
    const result = search(query)
    times.push(performance.now() - start)
    for (const neighbor of result.neighbors) if (truth[i].has(neighbor.id)) hits += 1
    candidates += result.candidates
  }
  return { recall: hits / (K * queries.length), candidates: candidates / queries.length, times }
}

// The grids are in increasing search effort. Keep the first setting reaching 95% calibration recall.
function calibrate(grid: readonly number[], run: (query: Vector, width: number) => SearchResult) {
  for (const width of grid) {
    const search: Search = (query) => run(query, width)
    const { recall } = measure(search, calibration)
    if (recall >= 0.95 || width === grid[grid.length - 1]) return { width, search, recall }
  }
  throw new Error('The calibration grid is empty')
}

const hnswRow = calibrate([10, 16, 24, 32, 48, 64, 96, 128, 192, 256], (q, searchWidth) =>
  graph.search(q, { k: K, searchWidth }),
)
const ivfRow = calibrate(
  [1, 2, 4, 8, 16, 32].filter((p) => p <= clusters),
  (q, probes) => ivf.search(q, { k: K, probes }),
)
const defaultSearch: Search = (q) => graph.search(q, { k: K })
const exactSearch: Search = (q) => exact.search(q, K)
const rows = [
  { name: 'HNSW', setting: `width=${hnswRow.width}`, ...hnswRow },
  ...(hnswRow.width === 32
    ? []
    : [
        {
          name: 'HNSW (default query)',
          setting: 'width=32',
          search: defaultSearch,
          recall: measure(defaultSearch, calibration).recall,
        },
      ]),
  { name: 'IVF-Flat clustered', setting: `probes=${ivfRow.width}`, ...ivfRow },
  { name: 'Exhaustive', setting: 'all', search: exactSearch, recall: measure(exactSearch, calibration).recall },
]

console.log(
  `${vectors.length} vectors, ${vectors[0].length} dimensions, HNSW retained numeric payload ${graph.residentBytes} bytes, Bun ${Bun.version}`,
)
const totals = rows.map((row) => ({ row, times: [] as number[], recall: 0, candidates: 0 }))
for (const { search } of rows) measure(search, calibration)
const repetitions = 5
for (let pass = 0; pass < repetitions; pass += 1) {
  for (let i = 0; i < rows.length; i += 1) {
    const total = totals[(pass + i) % rows.length]
    const result = measure(total.row.search, heldOut)
    total.times.push(...result.times)
    total.recall += result.recall
    total.candidates += result.candidates
  }
}
console.table(
  totals.map(({ row, times, recall, candidates }) => ({
    method: row.name,
    setting: row.setting,
    'calibration recall': row.recall.toFixed(4),
    'test recall': (recall / repetitions).toFixed(4),
    'scored/query': (candidates / repetitions).toFixed(2),
    'p95 ms': times.toSorted((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1].toFixed(3),
  })),
)
