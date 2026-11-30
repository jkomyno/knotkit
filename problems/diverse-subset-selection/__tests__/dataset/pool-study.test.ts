import { describe, expect, it } from 'bun:test'
import { kullbackLeiblerDivergence } from 'knotkit/distance'
import { hypergeometricDistribution, Probability } from 'knotkit/distribution'
import { chiSquaredGoodnessOfFitTest } from 'knotkit/hypothesis-test'
import { splitmix32 } from 'knotkit/prng'
import { weightedChoice } from 'knotkit/sampling'
import { PAIR_CANDIDATES, PAIR_PROPOSAL, TRIPLE_CANDIDATES } from '../support/fixtures'
import { drawPoolSubset, enumeratePoolLaw, relativeVarianceFromOverlap } from '../support/pool-study'
import { subsetWeights } from '../support/subset-oracle'

describe('finite-pool probability study', () => {
  const pairs = subsetWeights(PAIR_CANDIDATES, 2)

  it('checks the uniform cross-topic baseline and the determinant target law', () => {
    const overlap = hypergeometricDistribution({ populationSize: 4, successCount: 2, sampleSize: 2 })

    expect(overlap.probability(1)).toBeCloseTo(2 / 3, 14)
    expect(enumeratePoolLaw(pairs, PAIR_PROPOSAL, 4).target).toEqual([0, 8 / 21, 4 / 21, 6 / 21, 3 / 21, 0])
  })

  it.each([
    { poolSize: 4, corrected: 0.0404900898, uncorrected: 0.0747268702 },
    { poolSize: 16, corrected: 0.0057648858, uncorrected: 0.0578937884 },
    { poolSize: 32, corrected: 0.0010984335, uncorrected: 0.0551761248 },
  ])('recovers the pooled law by enumeration (pool size = $poolSize)', ({ poolSize, corrected, uncorrected }) => {
    const law = enumeratePoolLaw(pairs, PAIR_PROPOSAL, poolSize)

    expect(law.meanNormalizer).toBeCloseTo(21, 10)
    expect(law.rankFailure).toBeCloseTo(0.75 ** poolSize + 0.25 ** poolSize, 14)
    expect(kullbackLeiblerDivergence(law.target, law.corrected)).toBeCloseTo(corrected, 9)
    expect(kullbackLeiblerDivergence(law.target, law.uncorrected)).toBeCloseTo(uncorrected, 9)
    expect(relativeVarianceFromOverlap(pairs, law.target, PAIR_PROPOSAL, poolSize)).toBeCloseTo(
      law.relativeVariance,
      12,
    )
  })

  it('agrees with the overlap variance identity for triples', () => {
    const triples = subsetWeights(TRIPLE_CANDIDATES, 3)
    const proposal = [0.375, 0.25, 0.125, 0.125, 0.125]
    const law = enumeratePoolLaw(triples, proposal, 8)

    expect(law.rankFailure).toBeGreaterThan(0)
    expect(law.meanNormalizer).toBeCloseTo(
      triples.reduce((sum, row) => sum + row.weight, 0),
      12,
    )
    expect(relativeVarianceFromOverlap(triples, law.target, proposal, 8)).toBeCloseTo(law.relativeVariance, 12)
  })

  it('fits seeded exact and pooled draws and detects the missing importance correction', () => {
    const poolSize = 16
    const law = enumeratePoolLaw(pairs, PAIR_PROPOSAL, poolSize)
    const positiveIndices = [1, 2, 3, 4]
    const trials = 6_000
    const seed = 41_622

    function fit(probabilities: readonly number[], draw: (random: ReturnType<typeof splitmix32>) => number): number {
      const random = splitmix32(seed)
      const counts = pairs.map(() => 0)

      for (let trial = 0; trial < trials; trial += 1) {
        counts[draw(random)] += 1
      }

      expect(counts[0] + counts[5], `zero-volume draws, seed ${seed}`).toBe(0)
      return chiSquaredGoodnessOfFitTest(
        positiveIndices.map((index) => counts[index]),
        positiveIndices.map((index) => Probability.make(probabilities[index])),
      ).pValue
    }

    const weights = pairs.map(({ weight }) => weight)

    expect(
      fit(law.target, (random) => weightedChoice(random, weights)),
      `full pool, seed ${seed}`,
    ).toBeGreaterThan(0.01)
    expect(
      fit(law.corrected, (random) => drawPoolSubset(random, pairs, PAIR_PROPOSAL, poolSize, true)),
      `corrected, seed ${seed}`,
    ).toBeGreaterThan(0.01)
    expect(
      fit(law.corrected, (random) => drawPoolSubset(random, pairs, PAIR_PROPOSAL, poolSize, false)),
      `uncorrected, seed ${seed}`,
    ).toBeLessThan(0.0001)
  })
})
