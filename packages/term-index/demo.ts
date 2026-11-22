import { termIndex } from 'knotkit/term-index'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const documents = [
  { title: 'Cache guide', section: 'basics', words: 'cache cache invalidation rules' },
  { title: 'Setup', section: 'basics', words: 'cache setup for teams' },
  {
    title: 'Operations',
    section: 'operations',
    words: 'cache across distributed services with replicas and retention',
  },
  { title: 'Queues', section: 'operations', words: 'queue jobs' },
]

function searchDocs(): DemoResult {
  const index = termIndex(documents, (document) => document.words.split(' '))
  const term = 'cache'
  const counts = new Map([...index.postings(term)].map(({ id, count }) => [id, count]))
  const matches = index.search([term])
  const eligibleIds = new Set(documents.flatMap(({ section }, id) => (section === 'operations' ? [id] : [])))
  const operations = index.search([term], { limit: 1, eligibleIds })

  return {
    summary: [
      `Query “${term}” matches ${index.documentFrequency(term)} of ${index.documentCount} help articles.`,
      ...matches.map(({ id, score }) => {
        const length = index.documentLength(id)
        return `${documents[id].title} — ${counts.get(id)} of ${length} words match. BM25 ${score.toFixed(3)}.`
      }),
      'Cache guide wins on repeated matches. Setup beats Operations with the same match count in fewer words.',
      `A one-hit search returns ${documents[matches[0].id].title} overall and ${documents[operations[0].id].title} in the operations section.`,
    ],
    figures: [
      {
        id: 'cache-search',
        plots: [
          {
            title: 'Three help articles match “cache”',
            xLabel: 'Matched words / article length',
            yLabel: 'BM25 score',
            legend: false,
            xTicks: matches.map(({ id }, value) => ({
              value,
              label: `${documents[id].title} (${counts.get(id)}/${index.documentLength(id)})`,
            })),
            series: [
              {
                label: 'BM25 score',
                x: matches.map((_, position) => position),
                y: matches.map(({ score }) => score),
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
  title: 'Rank help articles by keyword relevance',
  context: 'Search four sample help articles. BM25 weighs repeated matches and the length of each article.',
  build: searchDocs,
}
