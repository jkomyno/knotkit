import { describe, expect, it } from 'bun:test'
import { NeighborCount } from 'src'
import { captureError } from 'knotkit/testing'
import fc from 'fast-check'
import { hnsw } from 'src/hnsw'
import { exactNeighbors } from '../support/exact-neighbors'

describe('hnsw', () => {
  it('matches an independent exact ranking when the base layer can retain every connection', () => {
    const row = fc.tuple(fc.integer({ min: -8, max: 8 }), fc.integer({ min: -8, max: 8 }))

    fc.assert(
      fc.property(
        fc.array(row, { minLength: 1, maxLength: 15 }),
        row,
        fc.nat(20).map(NeighborCount.make),
        (vectors, query, k) => {
          const degree = Math.max(2, vectors.length)
          const index = hnsw(vectors, { degree, buildWidth: degree, seed: 73 })

          expect(index.search(query, { k, searchWidth: vectors.length })).toEqual({
            neighbors: exactNeighbors(vectors, query, k),
            candidates: k === 0 ? 0 : vectors.length,
          })
        },
      ),
      { seed: 2590, numRuns: 80 },
    )
  })

  it('holds a coordinate snapshot and preserves original positions after mutation', () => {
    const vectors = [new Float64Array([3]), new Float64Array([0]), new Float64Array([2])]
    const index = hnsw(vectors)

    vectors[0][0] = 100
    vectors.reverse()
    expect(index.search([3], { k: NeighborCount.make(2) }).neighbors).toEqual([
      { id: 0, squaredDistance: 0 },
      { id: 2, squaredDistance: 1 },
    ])
  })

  it('scores a repeated visit once across layers and reports only reachable base-layer hits', () => {
    const index = hnsw(
      Array.from({ length: 12 }, () => [0]),
      { degree: 2, buildWidth: 5, seed: 0 },
    )
    const result = index.search([0], { k: NeighborCount.make(12), searchWidth: 12 })

    expect(result.neighbors).toEqual([0, 1, 2, 3, 4].map((id) => ({ id, squaredDistance: 0 })))
    expect(result.candidates).toBe(6)
  })

  it('validates geometry, seeds, query vectors and search budgets', () => {
    for (const options of [{ degree: 1 }, { degree: 2.5 }, { buildWidth: 15 }, { seed: -1 }, { seed: 2 ** 32 }]) {
      expect(captureError(() => hnsw([[0]], options))).toMatchObject({ code: 'INVALID_OPTIONS' })
    }

    expect(captureError(() => hnsw([[]]))).toMatchObject({ code: 'INVALID_VECTORS' })
    const index = hnsw([[0], [1]])

    for (const options of [
      { k: NeighborCount.make(0), searchWidth: 0 },
      { k: NeighborCount.make(3), searchWidth: 1 },
    ]) {
      expect(captureError(() => index.search([0], options))).toMatchObject({ code: 'INVALID_OPTIONS' })
    }

    expect(captureError(() => index.search([], { k: NeighborCount.make(0) }))).toMatchObject({ code: 'INVALID_QUERY' })
  })

  it('replays a seeded multi-layer build and scores a subset of a separated corpus', () => {
    const vectors = Array.from({ length: 256 }, (_, id) => [id % 16, Math.floor(id / 16)])
    const options = { degree: 4, buildWidth: 16, seed: 823 }
    const index = hnsw(vectors, options)
    const result = index.search([7, 8], { k: NeighborCount.make(3), searchWidth: 8 })

    expect(result.neighbors[0]).toEqual({ id: 135, squaredDistance: 0 })
    expect(result.candidates).toBeLessThan(vectors.length)
    expect(index.residentBytes).toBeGreaterThan(vectors.length * 2 * 8)
    expect(hnsw(vectors, options).search([7, 8], { k: NeighborCount.make(3), searchWidth: 8 })).toEqual(result)
  })
})
