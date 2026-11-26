import type { Demo } from '../../scripts/demos/types'
import { loadFixtures } from './__tests__/support/fixtures'
import { type IndexCall, postingLengths, recordIndexCalls } from './__tests__/support/index-trace'
import { __MINIMIZER_INDEX_LAYOUTS, clusterReads } from './src'

const grouped = new Intl.NumberFormat('en-US')

function postingHistogram(calls: readonly IndexCall[]): { readonly length: number; readonly minimizers: number }[] {
  const lengths = new Map<number, number>()

  for (const [operation, keys] of calls) {
    if (operation === 'add') {
      for (const key of new Set(keys)) {
        lengths.set(key, (lengths.get(key) ?? 0) + 1)
      }
    }
  }

  const histogram = new Map<number, number>()

  for (const length of lengths.values()) {
    histogram.set(length, (histogram.get(length) ?? 0) + 1)
  }

  return [...histogram]
    .map(([length, minimizers]) => ({ length, minimizers }))
    .toSorted((left, right) => left.length - right.length)
}

export const demo: Demo = {
  title: 'Read clustering',
  context:
    'The clustering algorithm groups reads by shared sequence features and uses an index to find candidate groups.',
  build: () => {
    const { reads } = loadFixtures()[0].load()
    const { createIndex, calls } = recordIndexCalls(__MINIMIZER_INDEX_LAYOUTS['inline-singleton'])
    const { representatives, index } = clusterReads(reads, createIndex)
    const lengths = postingLengths(calls)
    const singletonShare = (100 * (lengths.withOnePosting / lengths.minimizers)).toFixed(1)
    const histogram = postingHistogram(calls)
    const longest = histogram[histogram.length - 1]

    return {
      summary: [
        `Pinned synthetic fixture: ${reads.length} reads and ${representatives.length} representatives.`,
        `${singletonShare}% of ${index.size} index keys hold one posting.`,
        'The inline-singleton layout stores one representative ID directly for those keys.',
      ],
      figures: [
        {
          id: 'posting-lengths',
          plots: [
            {
              title: `${singletonShare}% of ${grouped.format(lengths.minimizers)} minimizers hold one posting; ${longest.minimizers === 1 ? 'one holds' : `${longest.minimizers} hold`} ${longest.length}`,
              xLabel: 'Representative IDs per minimizer (posting length)',
              yLabel: 'Minimizers with that posting length',
              xScale: 'log',
              yScale: 'log',
              xTicks: [1, 2, 5, 10, 20, longest.length].map((value) => ({ value, label: String(value) })),
              notes: [
                {
                  x: 1,
                  y: lengths.withOnePosting,
                  text: `${grouped.format(lengths.withOnePosting)} stored inline`,
                  placement: 'right',
                },
              ],
              series: [
                {
                  label: 'Synthetic corpus',
                  kind: 'scatter',
                  x: histogram.map(({ length }) => length),
                  y: histogram.map(({ minimizers }) => minimizers),
                },
              ],
            },
          ],
        },
      ],
    }
  },
}
