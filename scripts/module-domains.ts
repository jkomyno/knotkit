/**
 * Groups modules by what a caller is doing, for the README module lists, the
 * docs sidebar, the module index, and the router. Every documented module must
 * appear exactly once; `capabilities:build` and the docs `buildCatalog` fail
 * otherwise, so a new module cannot land ungrouped.
 */
export const domains = [
  {
    id: 'collections',
    label: 'Collections',
    blurb: 'Queues, heaps, sets, maps, interval indexes, sorted blocks, caches, and rate limits.',
    modules: [
      'bitset',
      'cache',
      'deque',
      'disjoint-set',
      'frequency-table',
      'heap',
      'interval-index',
      'ordered-map',
      'rate-limit',
      'snapshot-set',
      'sorted-block',
      'sorted-merge',
    ],
  },
  {
    id: 'search',
    label: 'Search and text',
    blurb: 'Prefix lookup, posting lists, and ranked retrieval.',
    modules: ['inverted-index', 'prefix-index', 'term-index', 'trie'],
  },
  {
    id: 'graphs',
    label: 'Graphs and optimization',
    blurb: 'Traversal, shortest paths, rewriting, fixed points, and search.',
    modules: ['combinatorics', 'e-graph', 'evolution', 'fixpoint', 'graph'],
  },
  {
    id: 'statistics',
    label: 'Randomness and statistics',
    blurb: 'Seeded sources, sampling, distributions, tests, sketches, and static filters.',
    modules: ['distance', 'distribution', 'hypothesis-test', 'prng', 'sampling', 'scalar-sketch', 'static-filter'],
  },
  {
    id: 'utilities',
    label: 'Serialization and utilities',
    blurb: 'Hashing, order-preserving keys, error classes, and binary envelopes.',
    modules: ['cas', 'errors', 'hash', 'key-encoding', 'wire'],
  },
] as const

export type DomainId = (typeof domains)[number]['id']

export function domainOf(moduleName: string): DomainId {
  const domain = domains.find((candidate) => (candidate.modules as readonly string[]).includes(moduleName))

  if (domain === undefined) {
    throw new Error(
      `Module \`${moduleName}\` belongs to no domain. Add it to scripts/module-domains.ts so the READMEs, sidebar, and index can place it.`,
    )
  }

  return domain.id
}
