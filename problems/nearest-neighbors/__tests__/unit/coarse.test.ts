import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { trainKMeans } from 'src/coarse'
import { exactNeighbors } from '../support/exact-neighbors'

describe('trainKMeans', () => {
  it('assigns every vector to its nearest returned centroid, even when iterations stop before convergence', () => {
    const vector = fc.tuple(fc.integer({ min: -16, max: 16 }), fc.integer({ min: -16, max: 16 }))

    fc.assert(
      fc.property(
        fc.array(vector, { minLength: 1, maxLength: 24 }),
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 3 }),
        (vectors, requestedClusters, iterations) => {
          const { centroids, assignments } = trainKMeans(
            vectors,
            Math.min(requestedClusters, vectors.length),
            iterations,
          )

          expect(assignments).toEqual(vectors.map((v) => exactNeighbors(centroids, v, 1)[0].id))
        },
      ),
      { seed: 20_261_118, numRuns: 200 },
    )
  })
})
