import { describe, expect, it } from 'bun:test'
import { binomialCoefficient } from 'knotkit/combinatorics'
import { splitmix32, uniformInt } from 'knotkit/prng'
import { greedyDeterminantSubset } from 'src'
import { PAIR_CANDIDATES, TRIPLE_CANDIDATES } from '../support/fixtures'
import { subsetWeights, type IntegerCandidate } from '../support/subset-oracle'

describe('determinant subset conformance', () => {
  it('enumerates the six pair weights, including the two zero-volume pairs', () => {
    expect(subsetWeights(PAIR_CANDIDATES, 2).map(({ weight }) => weight)).toEqual([0, 8, 4, 6, 3, 0])
  })

  it('enumerates triples and observes the determinant of a non-orthogonal set', () => {
    const triples = subsetWeights(TRIPLE_CANDIDATES, 3)

    expect(BigInt(triples.length)).toBe(binomialCoefficient(TRIPLE_CANDIDATES.length, 3))
    expect(triples.find(({ indices }) => indices.join(',') === '0,1,2')?.weight).toBe(6)
    expect(triples.find(({ indices }) => indices.join(',') === '0,1,3')?.weight).toBe(6)
    expect(triples.find(({ indices }) => indices.join(',') === '0,1,4')?.weight).toBe(12)
  })

  it('maximizes each greedy step on seeded integer fixtures against exact Gram determinants', () => {
    const random = splitmix32(20_261_121)

    for (let trial = 0; trial < 32; trial += 1) {
      const candidates: IntegerCandidate[] = [
        { features: [1, 0, 0], quality: 1 },
        { features: [0, 1, 0], quality: 1 },
        { features: [0, 0, 1], quality: 1 },
      ]

      for (let index = 0; index < 4; index += 1) {
        const features = [1, uniformInt(random, 9) - 4, uniformInt(random, 9) - 4]

        candidates.push({ features, quality: 1 + uniformInt(random, 9) })
      }

      const { indices, logDeterminant } = greedyDeterminantSubset(candidates, 3)

      let selectedWeight = 1

      for (let size = 1; size <= indices.length; size += 1) {
        const selected = indices.slice(0, size)
        const prefix = selected.slice(0, -1)
        const extensions = subsetWeights(candidates, size).filter(({ indices: subset }) =>
          prefix.every((index) => subset.includes(index)),
        )

        selectedWeight =
          extensions.find(({ indices: subset }) => selected.every((index) => subset.includes(index)))?.weight ?? 0

        expect(selectedWeight, `seed 20261121, trial ${trial}, step ${size}`).toBeCloseTo(
          Math.max(...extensions.map(({ weight }) => weight)),
          12,
        )
      }

      expect(logDeterminant, `seed 20261121, trial ${trial}`).toBeCloseTo(Math.log(selectedWeight), 12)
    }
  })

  it('distinguishes a greedy result from the globally best determinant', () => {
    const candidates = [
      { features: [1, 1], quality: 3 },
      { features: [1, 0], quality: 2 },
      { features: [0, 1], quality: 2 },
    ]
    const { indices, logDeterminant } = greedyDeterminantSubset(candidates, 2)

    expect(indices).toEqual([0, 1])
    expect(logDeterminant).toBeCloseTo(Math.log(3), 14)
    expect(Math.max(...subsetWeights(candidates, 2).map(({ weight }) => weight))).toBe(4)
  })
})
