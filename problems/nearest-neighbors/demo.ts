import type { Demo } from '../../scripts/demos/types'
import sift10kRun from './__tests__/bench/results/hnsw-sift10k.json' with { type: 'json' }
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

const sift10k = sift10kRun.rows.map(({ heldOutRecall, p95Ms }) => {
  const sorted = p95Ms.toSorted((left, right) => left - right)

  return { recall: Number((100 * heldOutRecall).toFixed(1)), p95Ms: sorted[Math.floor(sorted.length / 2)] }
})
const [processor] = sift10kRun.machine.split(' · ')
const milliseconds = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 }).format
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
    const speedup = (exhaustive.p95Ms / hnswRow.p95Ms).toFixed(1)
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
        `HNSW finds ${hnswRow.recall}% of the true top 10 with ${speedup}× lower p95 latency.`,
        `Measured on ${sift10kRun.heldOutQueries} held-out SIFT10K queries.`,
        `On the ${count(synthetic.vectors.length)}-vector synthetic fixture, HNSW reaches 100% recall@${K} scoring ${count(graphExact.scored)} vectors per query; clustered IVF-Flat needs ${count(ivfExact.scored)}.`,
        `In a separate tiny replay, IVF-Flat scores ${flat.candidates} candidates and exhaustive search scores ${exact.candidates}.`,
      ],
      figures: [
        {
          id: 'sift10k-recall-latency',
          plots: [
            {
              title: `SIFT10K: HNSW keeps ${hnswRow.recall}% recall at ${speedup}× lower p95`,
              xLabel: `Median p95 query latency of three processes (ms, log scale; ${processor}, ${sift10kRun.runtime})`,
              yLabel: 'Held-out recall@10 (%)',
              xScale: 'log',
              xTicks: sift10k.map(({ p95Ms }) => ({ value: p95Ms, label: milliseconds(p95Ms) })),
              legend: false,
              series: [
                { label: 'HNSW', x: [narrow.p95Ms, hnswRow.p95Ms], y: [narrow.recall, hnswRow.recall] },
                {
                  label: 'Clustered IVF-Flat, 4 probes',
                  kind: 'scatter',
                  x: [ivfRow.p95Ms],
                  y: [ivfRow.recall],
                  colorIndex: 1,
                },
                {
                  label: 'Exhaustive',
                  kind: 'scatter',
                  x: [exhaustive.p95Ms],
                  y: [exhaustive.recall],
                  colorIndex: 5,
                },
              ],
              notes: [
                {
                  x: narrow.p95Ms,
                  y: narrow.recall,
                  text: `HNSW width 10, ${milliseconds(narrow.p95Ms)} ms`,
                  placement: 'right',
                },
                {
                  x: hnswRow.p95Ms,
                  y: hnswRow.recall,
                  text: `HNSW width 32, ${milliseconds(hnswRow.p95Ms)} ms`,
                  placement: 'right',
                },
                {
                  x: ivfRow.p95Ms,
                  y: ivfRow.recall,
                  text: `IVF-Flat, 4 probes, ${milliseconds(ivfRow.p95Ms)} ms: slower and lower than width 32`,
                  placement: 'right',
                },
                {
                  x: exhaustive.p95Ms,
                  y: exhaustive.recall,
                  text: `exhaustive, ${milliseconds(exhaustive.p95Ms)} ms`,
                  placement: 'below',
                },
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
