import { execFileSync } from 'node:child_process'
import { diskAnn, type DiskSearchResult, type Vector } from '../../src/index'
import { diskIvf } from '../support/disk-ivf'
import { searchDataset, siftDirectory } from '../support/search-datasets'
import { K, TRAINING } from '../support/workloads'

const directory = siftDirectory(process.argv)
const sift = directory !== undefined
const {
  vectors,
  calibration: { queries: calibration, truth: calibrationTruth },
  heldOut: { queries: heldOut, truth: heldOutTruth },
} = searchDataset(directory)
const uncached = process.platform === 'darwin' && !process.argv.includes('--buffered')
const options = {
  ...(sift ? { clusters: 32, iterations: 6, subquantizers: 16, codewords: 32 } : TRAINING),
  ramBudgetBytes: (sift ? 512 : 32) * 1024,
  configureFile: uncached
    ? (fd: number) => {
        // fd 3 shares the parent's open file description. Apply F_NOCACHE before the first write.
        execFileSync('python3', ['-c', 'import fcntl; fcntl.fcntl(3, fcntl.F_NOCACHE, 1)'], {
          stdio: ['ignore', 'ignore', 'pipe', fd],
        })
      }
    : undefined,
}
console.log(
  `dataset=${sift ? 'SIFT10K' : 'mixture'}, k=10, resident index cap=${options.ramBudgetBytes} bytes, I/O=${uncached ? 'F_NOCACHE' : 'OS-buffered'}, Bun ${Bun.version}/${process.platform}/${process.arch}`,
)
await using graph = await diskAnn(vectors, { ...options, degree: 16, buildWidth: 48, alpha: 1.2, seed: 20_261_118 })
await using flat = await diskIvf(vectors, options, false)
await using pq = await diskIvf(vectors, options, true)

interface Row {
  readonly name: string
  readonly settings: string
  readonly search: (query: Vector) => Promise<DiskSearchResult>
}

async function measure(row: Row, queries: readonly Vector[], expected: readonly Set<number>[]) {
  let hits = 0
  let pages = 0
  let candidates = 0
  const ms: number[] = []
  for (const [i, q] of queries.entries()) {
    const start = performance.now()
    const result = await row.search(q)
    ms.push(performance.now() - start)
    pages += result.pageReads
    candidates += result.candidates
    for (const hit of result.neighbors) if (expected[i].has(hit.id)) hits += 1
  }
  return { recall: hits / (K * queries.length), pages: pages / queries.length, exact: candidates / queries.length, ms }
}

const presets: Row[] = []
for (const searchWidth of sift ? [12, 20, 32, 48, 64, 96, 128, 192, 256] : [12, 20, 32, 48, 64, 96, 128]) {
  presets.push({
    name: 'DiskANN',
    settings: `width=${searchWidth},beam=4`,
    search: (q) => graph.search(q, { k: K, searchWidth, beamWidth: 4 }),
  })
}
for (const probes of sift ? [1, 2, 4, 8, 16, 32] : [1, 2, 4, 8, 16]) {
  presets.push({ name: 'IVF-Flat', settings: `probes=${probes}`, search: (q) => flat.search(q, K, probes) })
  for (const rerank of sift ? [16, 32, 64, 100, 256] : [16, 32, 64, 100]) {
    presets.push({
      name: 'IVF-PQ',
      settings: `probes=${probes},rerank=${rerank}`,
      search: (q) => pq.search(q, K, probes, rerank),
    })
  }
}

// Select on calibration alone. Prefer the fewest page reads meeting 95% recall, breaking ties by preset order.
const selected: Row[] = []
for (const name of ['DiskANN', 'IVF-Flat', 'IVF-PQ']) {
  const scores = []
  for (const row of presets.filter((p) => p.name === name)) {
    for (const q of calibration.slice(-8)) await row.search(q)
    const { recall, pages } = await measure(row, calibration, calibrationTruth)
    scores.push({ row, recall, pages })
  }
  const feasible = scores.filter((s) => s.recall >= 0.95).toSorted((a, b) => a.pages - b.pages)
  const winner = feasible[0] ?? scores.toSorted((a, b) => b.recall - a.recall || a.pages - b.pages)[0]
  console.log(
    `${name} calibration: ${winner.row.settings}, recall=${winner.recall.toFixed(4)}, pages=${winner.pages.toFixed(2)}`,
  )
  selected.push(winner.row)
}

// Rotate the three layouts between repetitions. P95 is the nearest-rank statistic of individual serial queries.
const layouts = [graph, flat, pq]
const totals = selected.map((row, index) => ({
  row,
  layout: layouts[index],
  ms: [] as number[],
  recall: 0,
  pages: 0,
  exact: 0,
}))
for (const row of selected) for (const q of calibration.slice(-8)) await row.search(q)
const repetitions = 3
for (let pass = 0; pass < repetitions; pass += 1) {
  for (let j = 0; j < totals.length; j += 1) {
    const sample = totals[(j + pass) % totals.length]
    const observed = await measure(sample.row, heldOut, heldOutTruth)
    sample.ms.push(...observed.ms)
    sample.pages += observed.pages
    sample.recall += observed.recall
    sample.exact += observed.exact
  }
}
console.table(
  totals.map(({ row, layout, ms, recall, pages, exact }) => ({
    layout: row.name,
    settings: row.settings,
    recall: (recall / repetitions).toFixed(4),
    'pages/query': (pages / repetitions).toFixed(2),
    'exact/query': (exact / repetitions).toFixed(2),
    'p95 ms': ms.toSorted((a, b) => a - b)[Math.ceil(ms.length * 0.95) - 1].toFixed(3),
    'resident bytes': layout.residentBytes,
    'cache bytes': layout.cacheBytes,
    'file bytes': layout.fileBytes,
  })),
)
