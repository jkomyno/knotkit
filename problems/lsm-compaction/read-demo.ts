import type { DemoResult } from '../../scripts/demos/types'
import { READ_FILTERS, replayReadPath } from './src/read-path'
import { compactionTrace } from './src/trace'

const labels = { none: 'No filter', 'split-block-bloom': 'Split-block Bloom', 'binary-fuse-8': 'Binary Fuse 8' }

export function pointLookupDemo(showTiming = false): DemoResult {
  const trace = compactionTrace('update-heavy')
  const rows = READ_FILTERS.map((kind) => ({
    method: labels[kind],
    ...replayReadPath(kind, trace, () => performance.now()),
  }))
  const [baseline] = rows
  const { hits, misses, example } = baseline

  return {
    summary: [
      'SSTable point lookups on the skewed trace, size-tiered compaction, fanout 4.',
      ...(example === undefined
        ? []
        : [
            `get(${example.key}) misses. ${example.candidates} runs span the key. Block lookups: ${rows.map((row) => `${row.method} ${row.example?.blockLookups}`).join(', ')}.`,
          ]),
      `${hits.queries} hits passed ${hits.candidates} run range checks; ${misses.queries} misses passed ${misses.candidates}. A deleted key counts as a miss.`,
      ...rows.map(
        (row) =>
          `${row.method}: ${row.hits.blockLookups} block lookups for hits, ${row.misses.blockLookups} for misses; ${row.filterBytes} B of live filter state.${showTiming ? ` Filter builds: ${row.buildMilliseconds.toFixed(2)} ms total.` : ''}`,
      ),
    ],
    figures: [
      {
        id: 'point-lookups',
        title: `Cost of ${misses.queries} missing-key lookups`,
        metrics: [
          { title: 'Block lookups', unit: 'lookups', ticks: [0, 1000, 2000, 3000, 4000] },
          { title: 'Live filter state', unit: 'bytes', ticks: [0, 512, 1024, 1536, 2048, 2560] },
        ],
        rows: rows.map((row) => ({
          method: row.method,
          values: [
            { value: row.misses.blockLookups, label: String(row.misses.blockLookups) },
            { value: row.filterBytes, label: `${row.filterBytes} B` },
          ],
        })),
      },
    ],
  }
}

if (import.meta.main) {
  console.log(pointLookupDemo(true).summary.join('\n'))
}
