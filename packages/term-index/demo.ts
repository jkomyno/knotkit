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
  const points = matches.map(({ id, score }) => ({
    label: `${documents[id].title}: “${term}” ×${counts.get(id) ?? 0}`,
    count: counts.get(id) ?? 0,
    length: index.documentLength(id) ?? 0,
    score,
  }))
  const once = points.filter(({ count }) => count === 1)
  const repeated = points.filter(({ count }) => count > 1)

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
        title: `${repeated[0].count} hits in ${repeated[0].length} words score ${repeated[0].score.toFixed(2)}; one hit scores ${once.map(({ length, score }) => `${score.toFixed(2)} in ${length}`).join(', ')}`,
        highlight: repeated[0].label,
        metrics: [
          { title: `BM25 score for “${term}”`, unit: 'Score (higher ranks first)', ticks: [0, 0.2, 0.4, 0.6] },
          {
            title: 'Article length',
            unit: 'Words',
            ticks: [0, ...new Set(points.map(({ length }) => length))].toSorted((left, right) => left - right),
          },
        ],
        rows: points.map(({ label, score, length }) => ({
          method: label,
          values: [
            { value: score, label: score.toFixed(2) },
            { value: length, label: `${length} words` },
          ],
        })),
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Rank help articles by keyword relevance',
  context: 'Search four sample help articles. BM25 weighs repeated matches and the length of each article.',
  build: searchDocs,
}
