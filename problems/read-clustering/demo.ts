import type { Demo } from '../../scripts/demos/types'
import { loadFixtures } from './__tests__/support/fixtures'
import { postingLengths, recordIndexCalls } from './__tests__/support/index-trace'
import { __MINIMIZER_INDEX_LAYOUTS, clusterReads } from './src'

export const demo: Demo = {
  title: 'Read clustering',
  context:
    'The clustering algorithm groups reads by shared sequence features and uses an index to find candidate groups.',
  build: () => {
    const { reads } = loadFixtures()[0].load()
    const { createIndex, calls } = recordIndexCalls(__MINIMIZER_INDEX_LAYOUTS['inline-singleton'])
    const { representatives, index } = clusterReads(reads, createIndex)
    const lengths = postingLengths(calls)
    const values = [
      lengths.withOnePosting,
      lengths.withTwoPostings,
      lengths.minimizers - lengths.withOnePosting - lengths.withTwoPostings,
    ]
    const labels = ['One', 'Two', 'Three or more']
    const singletonShare = (100 * (lengths.withOnePosting / lengths.minimizers)).toFixed(1)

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
              title: 'Most minimizers have one posting',
              xLabel: 'Representative IDs per minimizer',
              yLabel: 'Minimizers (count)',
              xTicks: labels.map((label, value) => ({ value, label })),
              series: [{ label: 'Synthetic corpus counts', kind: 'bar', x: [0, 1, 2], y: values }],
            },
          ],
        },
      ],
    }
  },
}
