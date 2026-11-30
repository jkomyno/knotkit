import { describe, expect, it } from 'bun:test'
import { NeighborCount } from 'src'
import fc from 'fast-check'
import { invertedFileFlat, invertedFileFlatClustered } from 'src/inverted-file-flat'
import { exactNeighbors } from '../support/exact-neighbors'

describe('invertedFileFlatClustered', () => {
  it('matches the input-order layout at every probe count and exhaustive scoring at full coverage', () => {
    const coordinate = fc.integer({ min: -8, max: 8 })
    const vector = fc.tuple(coordinate, coordinate, coordinate)

    fc.assert(
      fc.property(
        fc.array(vector, { minLength: 1, maxLength: 24 }),
        vector,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 24 }).map(NeighborCount.make),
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

          expect(flat.search(query, { k, probes: clusters })).toEqual({
            neighbors: exactNeighbors(vectors, query, k),
            candidates: vectors.length,
          })
        },
      ),
      { seed: 20261118, numRuns: 120 },
    )
  })
})
