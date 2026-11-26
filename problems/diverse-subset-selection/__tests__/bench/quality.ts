import { kullbackLeiblerDivergence, totalVariationDistance } from 'knotkit/distance'
import { loadFixtures, PAIR_CANDIDATES, PAIR_PROPOSAL } from '../support/fixtures'
import { enumeratePoolLaw, relativeVarianceFromOverlap } from '../support/pool-study'
import { measureSearch, UNIFORM_RUNS, UNIFORM_SEED } from '../support/search-study'
import { subsetWeights } from '../support/subset-oracle'

const pool = loadFixtures()[0].load()
const rows = subsetWeights(PAIR_CANDIDATES, 2)
const lastCandidate = PAIR_CANDIDATES.length - 1

function probabilityOfIncludingLastCandidate(probabilities: readonly number[]): number {
  return rows.reduce((sum, row, index) => sum + (row.indices.includes(lastCandidate) ? probabilities[index] : 0), 0)
}

const pooled = [4, 16, 32].map((poolSize) => {
  const law = enumeratePoolLaw(rows, PAIR_PROPOSAL, poolSize)

  return {
    poolSize,
    rankFailure: law.rankFailure,
    correctedKl: kullbackLeiblerDivergence(law.target, law.corrected),
    uncorrectedKl: kullbackLeiblerDivergence(law.target, law.uncorrected),
    correctedTotalVariation: totalVariationDistance(law.target, law.corrected),
    uncorrectedTotalVariation: totalVariationDistance(law.target, law.uncorrected),
    targetProbabilityOfIncludingLastCandidate: probabilityOfIncludingLastCandidate(law.target),
    correctedProbabilityOfIncludingLastCandidate: probabilityOfIncludingLastCandidate(law.corrected),
    relativeVariance: law.relativeVariance,
    overlapVariance: relativeVarianceFromOverlap(rows, law.target, PAIR_PROPOSAL, poolSize),
  }
})

console.log(
  JSON.stringify(
    {
      search: {
        candidateCount: pool.candidates.length,
        subsetSize: pool.subsetSize,
        uniformRuns: UNIFORM_RUNS,
        uniformSeed: UNIFORM_SEED,
        metrics: measureSearch(pool),
      },
      pooled,
    },
    null,
    2,
  ),
)
