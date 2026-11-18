import fc from 'fast-check'
import { invertedFileFlat, invertedFileFlatClustered } from 'src/inverted-file-flat'

describe('invertedFileFlatClustered', () => {
  it('matches the input-order layout at every probe count and exhaustive scoring at full coverage', () => {
    const coordinate = fc.integer({ min: -8, max: 8 })
    const vector = fc.tuple(coordinate, coordinate, coordinate)
    fc.assert(
      fc.property(
        fc.array(vector, { minLength: 1, maxLength: 24 }),
        vector,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 24 }),
        (vectors, query, requestedClusters, k) => {
          const clusters = Math.min(requestedClusters, vectors.length)
          const flat = invertedFileFlat(vectors, { clusters })
          const clustered = invertedFileFlatClustered(vectors, { clusters })
          let previousCount = 0
          for (let probes = 1; probes <= clusters; probes += 1) {
            const result = clustered.search(query, { probes, k })
            expect(result).toEqual(flat.search(query, { probes, k }))
            expect(result.candidates).toBeGreaterThanOrEqual(previousCount)
            previousCount = result.candidates
          }

          const neighbors = vectors
            .map((row, id) => ({
              id,
              squaredDistance: row.reduce((sum, value, d) => sum + (value - query[d]) ** 2, 0),
            }))
            .toSorted((a, b) => a.squaredDistance - b.squaredDistance || a.id - b.id)
            .slice(0, k)
          expect(flat.search(query, { k, probes: clusters })).toEqual({ neighbors, candidates: vectors.length })
        },
      ),
      { seed: 20261118, numRuns: 120 },
    )
  })
})
