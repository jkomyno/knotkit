import { prefixIndex } from 'knotkit/prefix-index'
import { termIndex } from 'knotkit/term-index'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const platforms = ['Linux', 'macOS', 'Windows', 'Docker', 'Kubernetes', 'Android', 'iOS', 'Web']
const guideTopics = [
  'Access',
  'Accounts',
  'Alerts',
  'Backups',
  'Billing',
  'Configuration',
  'Connection',
  'Container',
  'Context',
  'Deployments',
  'Logs',
  'Monitoring',
  'Queues',
  'Storage',
  'Tokens',
  'Webhooks',
]
const referenceTopics = [
  'Concurrency',
  'Config',
  'Configure',
  'Connect',
  'Connectivity',
  'Console',
  'Constraints',
  'Consumers',
  'Contacts',
  'Content',
  'Contracts',
  'Control',
  'Exports',
  'Regions',
  'Schemas',
  'Widgets',
]

function titlesFor(topics: readonly string[], tasks: readonly string[]): string[] {
  return topics.flatMap((topic) =>
    tasks.flatMap((task) => platforms.map((platform) => `${topic} ${task} on ${platform}`)),
  )
}

const articles = [
  ...titlesFor(guideTopics, [
    'setup',
    'limits',
    'migration',
    'permissions',
    'troubleshooting',
    'recovery',
    'monitoring',
    'upgrade',
    'security',
    'reference',
    'checklist',
    'examples',
  ]),
  ...titlesFor(referenceTopics, ['reference', 'examples', 'FAQ', 'troubleshooting']),
]
const prefix = 'con'
const limits = [1, 4, 8]
const count = new Intl.NumberFormat('en-US').format
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format

function compareLimits(): DemoResult {
  const termsByTitle = articles.map((title) => title.toLowerCase().split(' '))
  const index = termIndex(termsByTitle, (terms) => terms)
  const vocabulary = prefixIndex(index.keys())
  const matchingTerms = [...index.keys()].filter((term) => term.startsWith(prefix)).length
  const fullMatches = termsByTitle.filter((terms) => terms.some((term) => term.startsWith(prefix))).length
  const allTerms = [...vocabulary.keysWithPrefix(prefix, vocabulary.size)]
  const caps = allTerms.map((_, at) => at + 1)
  const coverage = (terms: readonly string[]): number[] =>
    caps.map((cap) => (100 * index.search(terms.slice(0, cap), { limit: index.documentCount }).length) / fullMatches)
  const alphabetical = coverage(allTerms)
  const byFrequency = coverage(
    allTerms.toSorted((left, right) => index.documentFrequency(right) - index.documentFrequency(left)),
  )
  const half = caps.find((cap) => alphabetical[cap - 1] >= 50) ?? caps.length
  const halfByFrequency = caps.find((cap) => byFrequency[cap - 1] >= 50) ?? caps.length
  const rows = limits.map((limit) => {
    const terms = [...vocabulary.keysWithPrefix(prefix, limit)]
    const hits = index.search(terms, { limit: index.documentCount })
    const lastTerm = terms.at(-1)
    const example = hits.find(({ id }) => articles[id].toLowerCase().startsWith(`${lastTerm} `))
    const suggested = terms.length <= 4 ? terms : [...terms.slice(0, 2), '…', terms[terms.length - 1]]

    return { limit, suggested, matches: hits.length, example: example === undefined ? undefined : articles[example.id] }
  })

  return {
    summary: [
      `${count(articles.length)} generated help titles.`,
      `${matchingTerms} terms start with “${prefix}”.`,
      `Full scan → ${count(fullMatches)} matching articles.`,
      ...rows.flatMap(({ limit, suggested, matches, example }) => [
        `Term cap ${limit} → ${count(matches)} articles (${percent(matches / fullMatches)} of full scan)`,
        `Suggestions → ${suggested.join(', ')}`,
        ...(example === undefined ? [] : [`Example → ${example}`]),
      ]),
    ],
    figures: [
      {
        id: 'prefix-expansion',
        plots: [
          {
            title: `A cap of ${half} terms reaches half the “${prefix}” matches; frequency order would need ${halfByFrequency}`,
            xLabel: `Maximum terms to expand (all ${allTerms.length} start with “${prefix}”)`,
            yLabel: `Share of the ${count(fullMatches)} articles a full scan finds (%)`,
            xTicks: [1, 4, 8, 12, 16].map((value) => ({ value, label: String(value) })),
            yTicks: [0, 25, 50, 75, 100].map((value) => ({ value, label: String(value) })),
            references: [{ axis: 'y', value: 50, label: 'half the matches' }],
            series: [
              { label: 'Most frequent terms first', x: caps, y: byFrequency, colorIndex: 5 },
              { label: 'Alphabetical, as keysWithPrefix yields', x: caps, y: alphabetical, colorIndex: 0 },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Autocomplete limits',
  context: 'Expand a partial word into suggestions, then search help articles for those words.',
  build: compareLimits,
}
