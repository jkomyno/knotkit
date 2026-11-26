import { writeFileSync } from 'node:fs'
import { arch, cpus, release, type } from 'node:os'
import { exhaustiveFlat, hnsw, invertedFileFlatClustered, type SearchResult, type Vector } from '../../src/index'
import { defaultSearchWidth } from '../../src/validation'
import { RECALL_TARGET, countHits, p95 } from '../support/measurement'
import { type LabeledQueries, searchDataset, siftDirectory } from '../support/search-datasets'
import { K } from '../support/workloads'

type Search = (query: Vector) => SearchResult

const directory = siftDirectory(process.argv)
const outIndex = process.argv.indexOf('--out')
const out = outIndex < 0 ? undefined : process.argv[outIndex + 1]
const { vectors, calibration, heldOut } = await searchDataset(directory)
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
    hits += countHits(result.neighbors, truth[i])
    candidates += result.candidates
  }

  return { recall: hits / (K * queries.length), candidates: candidates / queries.length, times }
}

function calibrate(grid: readonly number[], run: (query: Vector, width: number) => SearchResult) {
  for (const width of grid) {
    const search: Search = (query) => run(query, width)
    const { recall } = measure(search, calibration)

    if (recall >= RECALL_TARGET || width === grid[grid.length - 1]) {
      return { width, search, recall }
    }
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
const defaultWidth = defaultSearchWidth(K, vectors.length)
const defaultSearch: Search = (q) => graph.search(q, { k: K })
const exactSearch: Search = (q) => exact.search(q, K)
const rows = [
  { name: 'HNSW', setting: `width=${hnswRow.width}`, ...hnswRow },
  ...(hnswRow.width === defaultWidth
    ? []
    : [
        {
          name: 'HNSW (default query)',
          setting: `width=${defaultWidth}`,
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

for (const { search } of rows) {
  measure(search, calibration)
}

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

const measured = totals.map(({ row, times, recall, candidates }) => ({
  method: row.name,
  setting: row.setting,
  calibrationRecall: row.recall,
  heldOutRecall: recall / repetitions,
  scoredPerQuery: candidates / repetitions,
  p95Ms: p95(times),
}))
console.table(
  measured.map((row) => ({
    method: row.method,
    setting: row.setting,
    'calibration recall': row.calibrationRecall.toFixed(4),
    'test recall': row.heldOutRecall.toFixed(4),
    'scored/query': row.scoredPerQuery.toFixed(2),
    'p95 ms': row.p95Ms.toFixed(3),
  })),
)

if (out !== undefined) {
  const results = {
    dataset: directory === undefined ? 'synthetic' : 'sift10k',
    vectors: vectors.length,
    dimensions: vectors[0].length,
    heldOutQueries: heldOut.queries.length,
    residentBytes: graph.residentBytes,
    runtime: `Bun ${Bun.version}`,
    machine: `${cpus()[0].model} · ${type()} ${release()} ${arch()}`,
    rows: measured,
  }

  writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`)
}
