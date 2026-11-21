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
const limits = [1, 4, 16, 64, 128, 256]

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
  return {
    summary: [
      'Read the smallest record IDs across four sorted posting lists.',
      `The first 16 results pull ${countReads(16)} of ${recordCount} input IDs.`,
      'The merge keeps one pending ID per active list and advances the list that supplied the last result.',
    ],
    figures: [
      {
        id: 'prefix-reads',
        plots: [
          {
            title: 'Input read for a sorted prefix',
            xLabel: 'Results requested',
            yLabel: 'Input IDs read',
            series: [
              { label: 'Lazy merge', x: limits, y: limits.map(countReads) },
              { label: 'Materialize and sort', x: limits, y: limits.map(() => recordCount) },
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
