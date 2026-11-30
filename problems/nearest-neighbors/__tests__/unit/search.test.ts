import { describe, expect, it } from 'bun:test'
import { captureError, layoutRows } from 'knotkit/testing'
import { NeighborCount, exhaustiveFlat, NEAREST_NEIGHBOR_KINDS, __NEAREST_NEIGHBOR_LAYOUTS } from 'src'

const training = { clusters: 1, subquantizers: 1, codewords: 1 }

describe.each(layoutRows(NEAREST_NEIGHBOR_KINDS, __NEAREST_NEIGHBOR_LAYOUTS))('%s', (kind, build) => {
  it('rejects an empty or ragged corpus and coordinates that cannot be scored safely', () => {
    for (const vectors of [[], [[]], [[1], []], [[Number.NaN]], [[Number.MAX_VALUE]]]) {
      expect(captureError(() => build(vectors, training))).toMatchObject({ code: 'INVALID_VECTORS' })
    }
  })

  it('bounds training and query budgets and validates query coordinates', () => {
    const vectors = [[1], [2]]

    for (const options of [{ clusters: 3 }, { clusters: 0 }, { iterations: 0 }, { iterations: 1.5 }]) {
      expect(captureError(() => build(vectors, { ...training, ...options }))).toMatchObject({ code: 'INVALID_OPTIONS' })
    }

    const index = build(vectors, training)

    expect(index.kind).toBe(kind)

    for (const options of [
      { k: NeighborCount.make(1), probes: 0 },
      { k: NeighborCount.make(0), probes: 2 },
    ]) {
      expect(captureError(() => index.search([1], options))).toMatchObject({ code: 'INVALID_OPTIONS' })
    }

    for (const query of [[], [Number.POSITIVE_INFINITY], [Number.MAX_VALUE]]) {
      expect(captureError(() => index.search(query, { k: NeighborCount.make(0), probes: 1 }))).toMatchObject({
        code: 'INVALID_QUERY',
      })
    }
  })

  it('returns all available neighbors in position order from duplicate centroids', () => {
    const index = build([[7], [7], [7]], { ...training, clusters: 3 })

    expect(index.search([10], { k: NeighborCount.make(5), probes: 1 })).toEqual({
      candidates: 3,
      neighbors: [0, 1, 2].map((id) => ({ id, squaredDistance: 9 })),
    })
  })
})

it.each([-1, 0.5, NaN, 2 ** 53])('rejects neighbor count %s at construction', (value) => {
  expect(captureError(() => NeighborCount.make(value))).toMatchObject({ code: 'INVALID_OPTIONS' })
})

describe('exhaustiveFlat', () => {
  it('snapshots the corpus and picks the earlier position when a distance tie crosses k', () => {
    const vectors = [[3], [4], [1], [3]]
    const index = exhaustiveFlat(vectors)

    vectors[0][0] = 90
    expect(index.search([0], NeighborCount.make(2))).toEqual({
      candidates: 4,
      neighbors: [
        { id: 2, squaredDistance: 1 },
        { id: 0, squaredDistance: 9 },
      ],
    })
  })
})
