import { describe, expect, it } from 'bun:test'
import { diskAnn, exhaustiveFlat } from 'src'
import { loadFixtures } from '../support/fixtures'
import { K, TRAINING } from '../support/workloads'

const QUERY_COUNT = 20

describe('diskAnn', () => {
  it('recovers nearby IDs at bounded width, reads file pages, and reports full-precision scores', async () => {
    const { vectors, queries } = loadFixtures()[0].load()
    const corpus = vectors.slice(0, 512)
    const exact = exhaustiveFlat(corpus)

    await using graph = await diskAnn(corpus, { ...TRAINING, seed: 20_261_118, ramBudgetBytes: 8192 })
    let hits = 0

    for (const q of queries.slice(0, QUERY_COUNT)) {
      const observed = await graph.search(q, { k: K, searchWidth: 32, beamWidth: 4 })
      const truth = new Set(exact.search(q, K).neighbors.map((hit) => hit.id))

      expect(observed.candidates).toBeLessThan(corpus.length)
      expect(observed.pageReads).toBeGreaterThan(0)
      expect(new Set(observed.neighbors.map((hit) => hit.id)).size).toBe(K)

      for (const hit of observed.neighbors) {
        const distance = corpus[hit.id].reduce((sum, x, i) => sum + (x - q[i]) ** 2, 0)

        expect(hit.squaredDistance).toBe(distance)

        if (truth.has(hit.id)) {
          hits += 1
        }
      }
    }

    expect(hits / (QUERY_COUNT * K)).toBeGreaterThan(0.85)
  })
})
