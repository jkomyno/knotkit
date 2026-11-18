import { captureError } from '@knotkit/testing'
import fc from 'fast-check'
import { invertedFileProductQuantization } from 'src/inverted-file-product-quantization'

// Each coarse cluster has the same residuals. The two scalar codebooks converge to
// {-8, 8} and {-4, 4}, respectively. All eight reconstructions differ from their inputs.
const vectors = [
  [-9, -5],
  [-7, 3],
  [7, -3],
  [9, 5],
  [91, 195],
  [93, 203],
  [107, 197],
  [109, 205],
]
const reconstructions = [
  [-8, -4],
  [-8, 4],
  [8, -4],
  [8, 4],
  [92, 196],
  [92, 204],
  [108, 196],
  [108, 204],
]
const options = { clusters: 2, subquantizers: 2, codewords: 2 }

describe('invertedFileProductQuantization', () => {
  it('matches direct distances to independently reconstructed vectors across both coarse clusters', () => {
    const index = invertedFileProductQuantization(vectors, options)
    fc.assert(
      fc.property(
        fc.integer({ min: -50, max: 150 }),
        fc.integer({ min: -50, max: 250 }),
        fc.integer({ min: 1, max: 8 }),
        (x, y, k) => {
          const neighbors = reconstructions
            .map(([a, b], id) => ({ id, squaredDistance: (x - a) ** 2 + (y - b) ** 2 }))
            .toSorted((left, right) => left.squaredDistance - right.squaredDistance || left.id - right.id)
            .slice(0, k)
          expect(index.search([x, y], { k, probes: 2 })).toEqual({ neighbors, candidates: 8 })
        },
      ),
    )
  })

  it('scores only the probed list and keeps the training-time codes after input mutation', () => {
    const input = vectors.map((v) => Float64Array.from(v))
    const index = invertedFileProductQuantization(input, options)
    for (const v of input) v.fill(0)
    expect(index.search([92, 196], { k: 2, probes: 1 })).toEqual({
      neighbors: [
        { id: 4, squaredDistance: 0 },
        { id: 5, squaredDistance: 64 },
      ],
      candidates: 4,
    })
  })

  it('sums all coordinates of each subvector and breaks equal scores by original record position', () => {
    // One codeword per two-dimensional subspace reconstructs both records as their mean.
    const index = invertedFileProductQuantization(
      [
        [0, 0, 0, 0],
        [2, 4, 6, 8],
      ],
      {
        clusters: 1,
        subquantizers: 2,
        codewords: 1,
      },
    )
    expect(index.search([1, 4, 5, 5], { k: 2, probes: 1 })).toEqual({
      neighbors: [
        { id: 0, squaredDistance: 9 },
        { id: 1, squaredDistance: 9 },
      ],
      candidates: 2,
    })
  })

  it.each([
    { subquantizers: 0, codewords: 1 },
    { subquantizers: 1.5, codewords: 1 },
    { subquantizers: 3, codewords: 1 },
    { subquantizers: 2, codewords: 0 },
    { subquantizers: 2, codewords: 1.5 },
    { subquantizers: 2, codewords: 9 },
  ])('rejects invalid product geometry %o', (invalid) => {
    expect(captureError(() => invertedFileProductQuantization(vectors, { clusters: 1, ...invalid }))).toMatchObject({
      code: 'INVALID_OPTIONS',
    })
  })

  it('supports all 256 byte codewords and rejects an alphabet of 257', () => {
    const training = Array.from({ length: 257 }, (_, i) => [i % 256])
    const quantizer = { clusters: 1, subquantizers: 1, codewords: 256 }
    const index = invertedFileProductQuantization(training, quantizer)
    expect(index.search([255], { probes: 1, k: 1 }).neighbors).toEqual([{ id: 255, squaredDistance: 0 }])
    expect(
      captureError(() => invertedFileProductQuantization(training, { ...quantizer, codewords: 257 })),
    ).toMatchObject({ code: 'INVALID_OPTIONS' })
  })
})
