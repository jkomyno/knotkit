import { fstatSync, ftruncateSync } from 'node:fs'
import { NeighborCount, diskAnn } from 'src'
import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { exactNeighbors } from '../support/exact-neighbors'

const options = {
  degree: 4,
  buildWidth: 8,
  seed: 42,
  alpha: 1.2,
  iterations: 3,
  subquantizers: 1,
  codewords: 1,
  ramBudgetBytes: 4096,
}
const query = { k: NeighborCount.make(2), searchWidth: 16, beamWidth: 3 }

describe('diskAnn', () => {
  it('builds and searches with only a resident budget and k', async () => {
    await using index = await diskAnn([[0], [1], [3]], { ramBudgetBytes: 8192 })
    expect((await index.search([2], { k: NeighborCount.make(2) })).neighbors).toEqual([
      { id: 1, squaredDistance: 1 },
      { id: 2, squaredDistance: 1 },
    ])
  })

  it('snapshots training and query coordinates before asynchronous reads and preserves input IDs', async () => {
    const vectors = [[4], [0], [2], [-2]]
    const pending = diskAnn(vectors, options)

    vectors[1][0] = 1000
    await using index = await pending
    const q = [0]
    const result = index.search(q, query)

    q[0] = 1000
    expect((await result).neighbors).toEqual([
      { id: 1, squaredDistance: 0 },
      { id: 2, squaredDistance: 4 },
    ])
  })

  it('reaches all duplicate records at full search width after pruning equal distances', async () => {
    const vectors = Array.from({ length: 12 }, () => [0])

    await using index = await diskAnn(vectors, { ...options, degree: 3, buildWidth: 12 })
    const result = await index.search([0], { k: NeighborCount.make(12), searchWidth: 12, beamWidth: 2 })

    expect(result.neighbors.map((hit) => hit.id)).toEqual(vectors.map((_, id) => id))
  })

  it('reports a short record file and releases the file descriptor after a failed read', async () => {
    let descriptor = -1
    await using index = await diskAnn([[0], [1]], {
      ...options,
      configureFile: (fd) => {
        descriptor = fd
      },
    })
    const { dev, ino, birthtimeNs } = fstatSync(descriptor, { bigint: true })

    ftruncateSync(descriptor, 0)
    await expect(index.search([0], query)).rejects.toMatchObject({ code: 'INCOMPLETE_IO' })
    await index.close()

    // Another worker can open a file using the released descriptor number.
    let originalFileOpen: boolean

    try {
      const current = fstatSync(descriptor, { bigint: true })

      originalFileOpen = current.dev === dev && current.ino === ino && current.birthtimeNs === birthtimeNs
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EBADF')) {
        throw error
      }

      originalFileOpen = false
    }

    expect(originalFileOpen).toBe(false)
  })

  it('drains overlapping queries on close and rejects further searches', async () => {
    const index = await diskAnn([[0], [2], [4]], options)
    const first = index.search([2], query)
    const second = index.search([4], query)
    const closing = index.close()

    await expect(index.search([0], query)).rejects.toMatchObject({ code: 'INDEX_CLOSED' })
    expect((await first).neighbors[0].id).toBe(1)
    expect((await second).neighbors[0].id).toBe(2)
    await closing
    await index.close()
  })

  it('reads a multi-page node once and serves a subsequent search from the budgeted cache', async () => {
    const row = new Float64Array(600).fill(2)

    await using index = await diskAnn([row], { ...options, ramBudgetBytes: 14_000 })
    expect(index.fileBytes).toBe(8192)
    expect(index.cacheBytes).toBe(8192)
    expect(index.residentBytes).toBeLessThanOrEqual(14_000)
    expect(await index.search(row, query)).toEqual({
      neighbors: [{ id: 0, squaredDistance: 0 }],
      pageReads: 2,
      candidates: 1,
    })
    expect((await index.search(row, query)).pageReads).toBe(0)
    expect(await index.search(row, { ...query, k: NeighborCount.make(0) })).toEqual({
      neighbors: [],
      pageReads: 0,
      candidates: 0,
    })
  })

  it('validates the resident budget, graph parameters, beam bounds and query dimensions', async () => {
    for (const update of [{ degree: 0 }, { buildWidth: 2 }, { seed: -1 }, { alpha: 0.9 }, { ramBudgetBytes: 1 }]) {
      await expect(diskAnn([[1]], { ...options, ...update })).rejects.toMatchObject({ code: 'INVALID_OPTIONS' })
    }

    await using index = await diskAnn([[1], [2]], options)

    for (const update of [{ beamWidth: 0 }, { searchWidth: 1 }, { beamWidth: 17 }]) {
      await expect(index.search([1], { ...query, ...update })).rejects.toMatchObject({ code: 'INVALID_OPTIONS' })
    }

    await expect(index.search([], { ...query, k: NeighborCount.make(0) })).rejects.toMatchObject({
      code: 'INVALID_QUERY',
    })
  })

  it('returns exact distances and stable ties on generated one-dimensional corpora with full traversal', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: -32, max: 32 }), { minLength: 1, maxLength: 9 }),
        fc.integer({ min: -40, max: 40 }),
        async (values, q) => {
          const n = values.length

          await using index = await diskAnn(
            values.map((v) => [v]),
            { ...options, degree: n, buildWidth: n },
          )
          const observed = await index.search([q], { k: NeighborCount.make(n), searchWidth: n, beamWidth: 1 })

          expect(observed.neighbors).toEqual(
            exactNeighbors(
              values.map((v) => [v]),
              [q],
            ),
          )
          expect(observed.candidates).toBe(n)
        },
      ),
      { seed: 72, numRuns: 30 },
    )
  })
})
