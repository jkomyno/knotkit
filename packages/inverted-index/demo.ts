import { invertedIndex } from 'knotkit/inverted-index'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function query(seriesSize: number): DemoResult {
  const issues = Array.from({ length: seriesSize }, (_, id) => [
    ...(id % 32 === 0 ? ['urgent'] : []),
    ...(id % 96 === 0 ? ['review'] : []),
  ])
  const index = invertedIndex(issues, (labels) => labels)
  const urgent = [...index.postings('urgent')]
  const review = [...index.postings('review')]
  const matched: number[] = []
  index.forEachAny(['urgent', 'review'], (id) => matched.push(id))

  return {
    summary: [
      `Indexed ${index.recordCount} records under ${index.size} labels.`,
      `The two posting lists have ${urgent.length + review.length} entries and the union emits ${matched.length} unique IDs.`,
      'Build the index once when repeated queries over fixed tags make a full scan wasteful.',
    ],
    figures: [
      {
        id: 'postings-union',
        plots: [
          {
            title: 'A repeated tag query over fixed records',
            xLabel: 'Query work and result',
            yLabel: 'Records or posting entries (count)',
            yScale: 'log',
            xTicks: [
              { value: 0, label: 'Full scan' },
              { value: 1, label: 'Posting entries' },
              { value: 2, label: 'Unique matches' },
            ],
            series: [
              {
                label: 'Counts on the fixture',
                x: [0, 1, 2],
                y: [index.recordCount, urgent.length + review.length, matched.length],
                kind: 'bar',
              },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Tag queries over packed postings',
  context: 'An inverted index lists the records for each label, so a tag query can read just those lists.',
  build: () => query(2048),
  choices: [
    { label: '2,048 tagged records', build: () => query(2048) },
    { label: '8,192 tagged records', build: () => query(8192) },
  ],
}
