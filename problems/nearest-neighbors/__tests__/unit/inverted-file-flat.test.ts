import { captureError } from '@knotkit/testing'
import { invertedFileFlat, invertedFileFlatClustered } from 'src/inverted-file-flat'

describe.each([invertedFileFlat, invertedFileFlatClustered])('$name', (build) => {
  it('scores only the probed cluster and preserves input IDs when the payloads are interleaved', () => {
    const vectors = [
      [0, 0],
      [10, 10],
      [1, 0],
      [11, 10],
      [0, 0],
    ]
    const index = build(vectors, { clusters: 2 })

    expect(index.search([0, 0], { k: 5, probes: 1 })).toEqual({
      neighbors: [
        { id: 0, squaredDistance: 0 },
        { id: 4, squaredDistance: 0 },
        { id: 2, squaredDistance: 1 },
      ],
      candidates: 3,
    })
  })

  it('keeps the original coordinates and original IDs after the caller edits its vectors', () => {
    const vectors = [new Float64Array([0]), new Float64Array([10]), new Float64Array([1])]
    const index = build(vectors, { clusters: 2 })
    vectors[0][0] = 200
    vectors.reverse()

    expect(index.search([0], { k: 1, probes: 2 })).toEqual({
      neighbors: [{ id: 0, squaredDistance: 0 }],
      candidates: 3,
    })
  })

  it('validates the query and scores zero candidates when k is zero', () => {
    const index = build([[0, 0]], { clusters: 1 })
    expect(index.search([0, 0], { k: 0, probes: 1 })).toEqual({ neighbors: [], candidates: 0 })
    expect(captureError(() => index.search([0], { k: 0, probes: 1 }))).toMatchObject({ code: 'INVALID_QUERY' })
  })
})
