import { numberOrder } from 'knotkit/heap'
import { invertedIndex } from 'knotkit/inverted-index'
import type { Demo, DemoResult } from '../../scripts/demos/types'
import { mergeSorted } from './src'

const keys = [0, 1, 2, 3]
const recordCount = 256
const index = invertedIndex(
  Array.from({ length: recordCount }, (_, id) => id),
  (id) => [id % keys.length],
)
const limits = Array.from({ length: 9 }, (_, power) => 2 ** power)
const prefix = 16

function countReads(limit: number): number {
  let read = 0
  const count = function* (source: Iterable<number>): Generator<number> {
    for (const id of source) {
      read += 1
      yield id
    }
  }
  const merged = mergeSorted(
    numberOrder,
    keys.map((key) => count(index.postings(key))),
  )

  for (let emitted = 0; emitted < limit; emitted += 1) {
    merged.next()
  }

  merged.return()
  return read
}

function build(): DemoResult {
  const reads = limits.map(countReads)
  const prefixReads = countReads(prefix)

  return {
    summary: [
      'Read the smallest record IDs across four sorted posting lists.',
      `The first ${prefix} results pull ${prefixReads} of ${recordCount} input IDs.`,
      'The merge keeps one pending ID per active list and advances the list that supplied the last result.',
    ],
    figures: [
      {
        id: 'prefix-reads',
        plots: [
          {
            title: `A ${prefix}-result prefix reads ${prefixReads} of ${recordCount} IDs, only ${prefixReads - prefix} beyond the prefix itself`,
            xLabel: 'Results requested',
            yLabel: `Input IDs the lazy merge reads from ${keys.length} sorted lists`,
            xScale: 'log',
            yScale: 'log',
            xTicks: limits.filter((_, power) => power % 2 === 0).map((value) => ({ value, label: String(value) })),
            yTicks: limits.filter((_, power) => power % 2 === 0).map((value) => ({ value, label: String(value) })),
            references: [{ axis: 'y', value: recordCount, label: `Materialize and sort: all ${recordCount}` }],
            notes: [
              {
                x: prefix,
                y: prefixReads,
                text: `${prefix} results: ${prefixReads} reads`,
                placement: 'left',
              },
            ],
            series: [
              { label: 'One read per result', x: limits, y: limits, colorIndex: 5 },
              { label: 'Lazy merge', x: limits, y: reads, colorIndex: 0 },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Lazy sorted merge',
  context: 'Each posting list is already sorted. A small prefix needs only the next record from each list.',
  build,
}
