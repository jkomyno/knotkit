import { NeighborCount, exhaustiveFlat, invertedFileProductQuantization } from 'src'
import { diskIvf } from '../support/disk-ivf'
import { exactNeighbors } from '../support/exact-neighbors'

describe('diskIvf', () => {
  it('coalesces rows sharing a page and reranks original IDs from the PQ shortlist', async () => {
    const vectors = Array.from({ length: 160 }, (_, i) => [i % 7, (19 * i) % 29])
    const options = { clusters: 4, iterations: 4, codewords: 4, subquantizers: 2, ramBudgetBytes: 6000 }
    const q = [3, 12]
    const k = NeighborCount.make(10)
    const exact = exhaustiveFlat(vectors).search(q, k)
    await using flat = await diskIvf(vectors, options, 'inverted-file-flat')
    const scanned = await flat.search(q, k, 4)
    expect(scanned).toEqual({ neighbors: exact.neighbors, pageReads: 1, candidates: 160 })
    await using pq = await diskIvf(vectors, options, 'inverted-file-product-quantization')
    const shortlisted = invertedFileProductQuantization(vectors, options).search(q, {
      k: NeighborCount.make(24),
      probes: 2,
    })
    const shortlistIds = new Set(shortlisted.neighbors.map(({ id }) => id))
    const reranked = exactNeighbors(vectors, q)
      .filter(({ id }) => shortlistIds.has(id))
      .slice(0, 10)
    expect(await pq.search(q, k, 2, 24)).toEqual({ neighbors: reranked, pageReads: 1, candidates: 24 })
  })
})
