import { describe, expect, it } from 'bun:test'
import {
  NeighborCount,
  diskInvertedFileProductQuantization,
  exhaustiveFlat,
  invertedFileProductQuantization,
} from 'src'
import { denseBitset } from 'knotkit/bitset'
import { diskIvfFlat } from '../support/disk-ivf'
import { exactNeighbors } from '../support/exact-neighbors'

describe('diskInvertedFileProductQuantization', () => {
  it('coalesces rows sharing a page and reranks original IDs from the PQ shortlist', async () => {
    const vectors = Array.from({ length: 160 }, (_, i) => [i % 7, (19 * i) % 29])
    const options = { clusters: 4, iterations: 4, codewords: 4, subquantizers: 2, ramBudgetBytes: 6000 }
    const q = [3, 12]
    const k = NeighborCount.make(10)
    const exact = exhaustiveFlat(vectors).search(q, k)

    await using flat = await diskIvfFlat(vectors, options)
    const scanned = await flat.search(q, k, 4)

    expect(scanned).toEqual({ neighbors: exact.neighbors, pageReads: 1, candidates: 160 })
    await using pq = await diskInvertedFileProductQuantization(vectors, options)
    const shortlisted = invertedFileProductQuantization(vectors, options).search(q, {
      k: NeighborCount.make(24),
      probes: 2,
    })
    const shortlistIds = new Set(shortlisted.neighbors.map(({ id }) => id))
    const reranked = exactNeighbors(vectors, q)
      .filter(({ id }) => shortlistIds.has(id))
      .slice(0, 10)

    expect(await pq.search(q, { k, probes: 2, rerank: 24 })).toMatchObject({
      neighbors: reranked,
      pageReads: 1,
      candidates: 24,
    })
  })

  it('reads every eligible original ID exactly when the unique matches fit the budget', async () => {
    const vectors = [[0], [2], [100], [102]]
    const options = { clusters: 2, subquantizers: 1, codewords: 1, ramBudgetBytes: 4096 }
    const pending = diskInvertedFileProductQuantization(vectors, options)

    vectors[2][0] = 10
    await using index = await pending
    const k = NeighborCount.make(3)
    const query = [0]
    const local = await index.search(query, { k, probes: 1 })

    expect(local.neighbors.map(({ id }) => id)).toEqual([0, 1])

    const result = index.search(query, { k, eligibleIds: [3, 2, 3], rerank: 2 })

    query[0] = 102
    const closing = index.close()

    await expect(result).resolves.toMatchObject({
      neighbors: [
        { id: 2, squaredDistance: 10_000 },
        { id: 3, squaredDistance: 10_404 },
      ],
      candidates: 2,
      quantizedCandidates: 0,
    })
    await closing
    await expect(index.search(query, { k, eligibleIds: [] })).rejects.toMatchObject({ code: 'INDEX_CLOSED' })
  })

  it('ranks only eligible codes and reads the requested exact shortlist when matches exceed the budget', async () => {
    const vectors = [[0], [2], [100], [102], [104], [106], [108], [110]]
    const options = { clusters: 2, subquantizers: 1, codewords: 2, ramBudgetBytes: 4096 }
    const query = [106]
    const k = NeighborCount.make(2)
    const eligibleIds = denseBitset({ items: [7, 3, 2, 4, 6] })
    const allCodes = invertedFileProductQuantization(vectors, options).search(query, {
      k: NeighborCount.make(vectors.length),
      probes: 2,
    })
    const shortlisted = new Set(
      allCodes.neighbors
        .filter(({ id }) => eligibleIds.has(id))
        .slice(0, 3)
        .map(({ id }) => id),
    )
    const expected = exactNeighbors(vectors, query)
      .filter(({ id }) => shortlisted.has(id))
      .slice(0, k)

    await using index = await diskInvertedFileProductQuantization(vectors, options)
    expect(await index.search(query, { k, eligibleIds, rerank: 3 })).toMatchObject({
      neighbors: expected,
      candidates: 3,
      quantizedCandidates: 5,
    })
  })

  it('returns no work for empty requests and rejects invalid IDs or an undersized rerank', async () => {
    const options = { clusters: 1, subquantizers: 1, codewords: 1, ramBudgetBytes: 4096 }

    await using index = await diskInvertedFileProductQuantization([[0], [2]], options)
    const zero = NeighborCount.make(0)
    const k = NeighborCount.make(2)
    const empty = { neighbors: [], pageReads: 0, candidates: 0, quantizedCandidates: 0 }

    expect(await index.search([0], { k, eligibleIds: [] })).toEqual(empty)
    expect(await index.search([0], { k: zero, eligibleIds: [1] })).toEqual(empty)
    await expect(index.search([0], { k, eligibleIds: [2] })).rejects.toMatchObject({ code: 'INVALID_OPTIONS' })
    await expect(index.search([0], { k, eligibleIds: [0, 1], rerank: 1 })).rejects.toMatchObject({
      code: 'INVALID_OPTIONS',
    })
  })
})
