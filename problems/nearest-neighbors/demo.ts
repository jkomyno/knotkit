import type { Demo } from '../../scripts/demos/types'
import { NeighborCount, exhaustiveFlat, invertedFileFlat } from './src'

// Held-out SIFT10K rows from the in-memory benchmark in README.md.
const sift10k = [
  { method: 'HNSW width 10', recall: 93.8, p95Ms: 0.153 },
  { method: 'HNSW width 32', recall: 99.4, p95Ms: 0.219 },
  { method: 'Clustered IVF-Flat, 4 probes', recall: 94.4, p95Ms: 0.291 },
  { method: 'Exhaustive', recall: 100, p95Ms: 1.583 },
]

export const demo: Demo = {
  title: 'Nearest-neighbor search',
  context: 'Approximate vector search can answer faster by giving up some of the neighbors found by exhaustive search.',
  build: () => {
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
    const hnsw = sift10k[1]
    const exhaustive = sift10k[3]

    return {
      summary: [
        `HNSW finds ${hnsw.recall}% of the true top 10 with ${(exhaustive.p95Ms / hnsw.p95Ms).toFixed(1)}× lower p95 latency.`,
        'Measured on 50 held-out SIFT10K queries.',
        `In a separate tiny replay, IVF-Flat scores ${flat.candidates} candidates and exhaustive search scores ${exact.candidates}.`,
      ],
      figures: [
        {
          id: 'sift10k-recall-latency',
          plots: [
            {
              title: 'SIFT10K recall and latency',
              xLabel: 'p95 query latency (ms, log scale)',
              yLabel: 'Held-out recall@10 (%)',
              xScale: 'log',
              series: sift10k.map(({ method, recall, p95Ms }) => ({
                label: method,
                kind: 'scatter',
                x: [p95Ms],
                y: [recall],
              })),
            },
          ],
        },
      ],
    }
  },
}
