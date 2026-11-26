import { invertedIndex } from 'knotkit/inverted-index'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const grouped = new Intl.NumberFormat('en-US').format

function tagged(recordCount: number, every: number): { readonly entries: number; readonly matches: number } {
  const issues = Array.from({ length: recordCount }, (_, id) => [
    ...(id % every === 0 ? ['urgent'] : []),
    ...(id % (3 * every) === 0 ? ['review'] : []),
  ])
  const index = invertedIndex(issues, (labels) => labels)

  let matches = 0
  index.forEachAny(['urgent', 'review'], () => {
    matches += 1
  })
  return { entries: [...index.postings('urgent'), ...index.postings('review')].length, matches }
}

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
  const periods = [512, 256, 128, 64, 32, 16, 8, 4, 2]
  const sweep = periods.map((every) => tagged(seriesSize, every))
  const entries = urgent.length + review.length

  return {
    summary: [
      `Indexed ${index.recordCount} records under ${index.size} labels.`,
      `The two posting lists have ${entries} entries and the union emits ${matched.length} unique IDs.`,
      'Build the index once when repeated queries over fixed tags make a full scan wasteful.',
    ],
    figures: [
      {
        id: 'postings-union',
        plots: [
          {
            title: `A tag query reads postings in proportion to its matches; a scan reads all ${grouped(seriesSize)}`,
            xLabel: 'Unique records matching “urgent” or “review”',
            yLabel: 'Records scanned or posting entries read',
            xScale: 'log',
            yScale: 'log',
            xTicks: [4, 16, 64, 256, 1024].map((value) => ({ value, label: grouped(value) })),
            yTicks: [4, 16, 64, 256, seriesSize].map((value) => ({ value, label: grouped(value) })),
            references: [{ axis: 'y', value: seriesSize, label: `Full scan: ${grouped(seriesSize)} records` }],
            notes: [
              {
                x: matched.length,
                y: entries,
                text: `this demo: ${entries} entries for ${matched.length} matches`,
                placement: 'left',
              },
            ],
            series: [
              {
                label: 'Posting entries read',
                x: sweep.map(({ matches }) => matches),
                y: sweep.map(({ entries: read }) => read),
                colorIndex: 0,
              },
              {
                label: 'Unique matches',
                x: sweep.map(({ matches }) => matches),
                y: sweep.map(({ matches }) => matches),
                colorIndex: 5,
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
