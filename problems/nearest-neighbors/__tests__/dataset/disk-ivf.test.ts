import { exhaustiveFlat, invertedFileProductQuantization } from 'src'
import { diskIvf } from '../support/disk-ivf'

describe('diskIvf', () => {
  it('coalesces rows sharing a page and reranks original IDs from the PQ shortlist', async () => {
    const vectors = Array.from({ length: 160 }, (_, i) => [i % 7, (19 * i) % 29])
    const options = { clusters: 4, iterations: 4, codewords: 4, subquantizers: 2, ramBudgetBytes: 6000 }
    const q = [3, 12]
    const exact = exhaustiveFlat(vectors).search(q, 10)
    await using flat = await diskIvf(vectors, options, false)
    const scanned = await flat.search(q, 10, 4)
    expect(scanned).toEqual({ neighbors: exact.neighbors, pageReads: 1, candidates: 160 })
    await using pq = await diskIvf(vectors, options, true)
    const shortlisted = invertedFileProductQuantization(vectors, options).search(q, { k: 24, probes: 2 })
    const reranked = shortlisted.neighbors
      .map(({ id }) => ({ id, squaredDistance: (vectors[id][0] - 3) ** 2 + (vectors[id][1] - 12) ** 2 }))
      .toSorted((a, b) => a.squaredDistance - b.squaredDistance || a.id - b.id)
      .slice(0, 10)
    expect(await pq.search(q, 10, 2, 24)).toEqual({ neighbors: reranked, pageReads: 1, candidates: 24 })
  })
})
