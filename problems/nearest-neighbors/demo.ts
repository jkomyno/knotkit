import type { Demo } from '../../scripts/demos/types'
import { countHits } from './__tests__/support/measurement'
import { searchDataset } from './__tests__/support/search-datasets'
import { K } from './__tests__/support/workloads'
import {
  NeighborCount,
  type SearchResult,
  type Vector,
  exhaustiveFlat,
  hnsw,
  invertedFileFlat,
  invertedFileFlatClustered,
} from './src'

// Held-out SIFT10K rows from the in-memory benchmark in README.md.
const sift10k = [
  { method: 'HNSW width 10', recall: 93.8, p95Ms: 0.153 },
  { method: 'HNSW width 32', recall: 99.4, p95Ms: 0.219 },
  { method: 'Clustered IVF-Flat, 4 probes', recall: 94.4, p95Ms: 0.291 },
  { method: 'Exhaustive', recall: 100, p95Ms: 1.583 },
]
const SEARCH_WIDTHS = [10, 12, 16, 24, 32, 48, 64]
const PROBES = [1, 2, 4, 8, 16]
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format

function firstExact(rows: readonly { readonly recall: number; readonly scored: number }[]) {
  return rows.find(({ recall }) => recall === 100)!
}

export const demo: Demo = {
  title: 'Nearest-neighbor search',
  context: 'Approximate vector search can answer faster by giving up some of the neighbors found by exhaustive search.',
  build: async () => {
    const vectors = [
      [0, 0],
      [10, 10],
      [1, 0],
      [11, 10],
    ]
    const query = [1, 0]
    const k = NeighborCount.make(2)
    const flat = invertedFileFlat(vectors, { clusters: 2 }).search(query, { k, probes: 1 })
    const exact = exhaustiveFlat(vectors).search(query, k)
    const [narrow, hnswRow, ivfRow, exhaustive] = sift10k

    const synthetic = await searchDataset(undefined)
    const graph = hnsw(synthetic.vectors, { degree: 16, buildWidth: 100, seed: 20_261_118 })
    const clustered = invertedFileFlatClustered(synthetic.vectors, {
      clusters: PROBES[PROBES.length - 1],
      iterations: 6,
    })
    const { queries, truth } = synthetic.heldOut
    const sweep = (search: (query: Vector) => SearchResult) => {
      let hits = 0
      let scored = 0
      for (const [index, held] of queries.entries()) {
        const result = search(held)
        hits += countHits(result.neighbors, truth[index])
        scored += result.candidates
      }
      return { recall: (100 * hits) / (K * queries.length), scored: scored / queries.length }
    }
    const graphSweep = SEARCH_WIDTHS.map((searchWidth) => sweep((held) => graph.search(held, { k: K, searchWidth })))
    const ivfSweep = PROBES.map((probes) => sweep((held) => clustered.search(held, { k: K, probes })))
    const graphExact = firstExact(graphSweep)
    const ivfExact = firstExact(ivfSweep)

    return {
      summary: [
        `HNSW finds ${hnswRow.recall}% of the true top 10 with ${(exhaustive.p95Ms / hnswRow.p95Ms).toFixed(1)}× lower p95 latency.`,
        'Measured on 50 held-out SIFT10K queries.',
        `On the ${count(synthetic.vectors.length)}-vector synthetic fixture, HNSW reaches 100% recall@${K} scoring ${count(graphExact.scored)} vectors per query; clustered IVF-Flat needs ${count(ivfExact.scored)}.`,
        `In a separate tiny replay, IVF-Flat scores ${flat.candidates} candidates and exhaustive search scores ${exact.candidates}.`,
      ],
      figures: [
        {
          id: 'sift10k-recall-latency',
          plots: [
            {
              title: `SIFT10K: HNSW keeps ${hnswRow.recall}% recall at ${(exhaustive.p95Ms / hnswRow.p95Ms).toFixed(1)}× lower p95`,
              xLabel: 'p95 query latency (ms, log scale; Apple M1 Pro, Bun 1.4.0)',
              yLabel: 'Held-out recall@10 (%)',
              xScale: 'log',
              legend: false,
              series: [
                { label: 'HNSW', x: [narrow.p95Ms, hnswRow.p95Ms], y: [narrow.recall, hnswRow.recall] },
                { label: ivfRow.method, kind: 'scatter', x: [ivfRow.p95Ms], y: [ivfRow.recall], colorIndex: 1 },
                {
                  label: exhaustive.method,
                  kind: 'scatter',
                  x: [exhaustive.p95Ms],
                  y: [exhaustive.recall],
                  colorIndex: 5,
                },
              ],
              notes: [
                { x: narrow.p95Ms, y: narrow.recall, text: 'HNSW width 10', placement: 'right' },
                { x: hnswRow.p95Ms, y: hnswRow.recall, text: 'HNSW width 32', placement: 'right' },
                {
                  x: ivfRow.p95Ms,
                  y: ivfRow.recall,
                  text: 'IVF-Flat, 4 probes: slower and lower than width 32',
                  placement: 'right',
                },
                { x: exhaustive.p95Ms, y: exhaustive.recall, text: 'exhaustive', placement: 'below' },
              ],
            },
            {
              title: `Synthetic: HNSW is exact at ${count(graphExact.scored)} vectors scored, IVF at ${count(ivfExact.scored)}`,
              xLabel: `Vectors scored per query, of ${count(synthetic.vectors.length)} (log scale)`,
              yLabel: `Held-out recall@${K} (%), ${queries.length} queries`,
              xScale: 'log',
              legend: false,
              notes: [
                {
                  x: graphSweep[3].scored,
                  y: graphSweep[3].recall,
                  text: `HNSW, width ${SEARCH_WIDTHS[0]} to ${SEARCH_WIDTHS[SEARCH_WIDTHS.length - 1]}`,
                  placement: 'below',
                  colorIndex: 0,
                },
                {
                  x: ivfSweep[0].scored,
                  y: ivfSweep[0].recall,
                  text: `IVF-Flat, ${PROBES[0]} to ${PROBES[PROBES.length - 1]} probes`,
                  placement: 'right',
                  colorIndex: 1,
                },
              ],
              series: [
                {
                  label: 'HNSW, width 10 to 64',
                  x: graphSweep.map(({ scored }) => scored),
                  y: graphSweep.map(({ recall }) => recall),
                },
                {
                  label: 'IVF-Flat, 1 to 16 probes',
                  x: ivfSweep.map(({ scored }) => scored),
                  y: ivfSweep.map(({ recall }) => recall),
                  colorIndex: 1,
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
