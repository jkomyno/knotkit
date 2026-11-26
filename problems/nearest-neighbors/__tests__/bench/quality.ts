import { loadFixtures } from '../support/fixtures'
import { countHits } from '../support/measurement'
import { K, buildWorkloads } from '../support/workloads'

const { vectors, queries } = loadFixtures()[0].load()
const [exact, ...approximate] = buildWorkloads(vectors)
const truth = queries.map((query) => new Set(exact.search(query).neighbors.map((hit) => hit.id)))

console.table(
  [exact, ...approximate].map(({ kind, probes, search }) => {
    let hits = 0
    let candidates = 0

    for (const [i, query] of queries.entries()) {
      const result = search(query)

      candidates += result.candidates
      hits += countHits(result.neighbors, truth[i])
    }

    return {
      kind,
      probes: probes ?? 'all',
      'recall@10': (hits / (queries.length * K)).toFixed(4),
      'mean candidates': (candidates / queries.length).toFixed(1),
    }
  }),
)
