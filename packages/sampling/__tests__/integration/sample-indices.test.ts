import { hypergeometricDistribution } from '@knotkit/distribution'
import { chiSquaredGoodnessOfFitTest } from '@knotkit/hypothesis-test'
import { type RandomSource, splitmix32 } from '@knotkit/prng'
import { sampleIndices } from 'src'
import { assert } from 'vitest'
import { ACCEPT_P_VALUE, REJECT_P_VALUE, STUDY_SEED, countsOf, fitEvidence } from './helpers/fit'

describe('sampleIndices', () => {
  // The unit suite proves equal weights for small scripted subsets. This study covers a
  // range count in a 20-of-100 subset produced from a seeded stream.
  it('fits the hypergeometric subrange count and rejects low-biased words', () => {
    const populationSize = 100
    const sampleSize = 20
    const successCount = 30
    const categories = sampleSize + 1
    const law = hypergeometricDistribution({ populationSize, successCount, sampleSize })
    const probabilities = Array.from({ length: categories }, (_, index) => law.probability(index))
    const random = splitmix32(STUDY_SEED)
    const controlRandom = splitmix32(STUDY_SEED)
    // Floyd's collision replacements are all at least 80. With candidate words 0 through 15, the subrange
    // count is the number of distinct candidates over 20 draws. P(count >= 10) is 0.95169 versus 0.03070.
    const control = () => Math.floor(16 * controlRandom()) / 2 ** 32
    const trials = 1_024
    const observe = (source: RandomSource): number => {
      let inRange = 0
      for (const index of sampleIndices(source, populationSize, sampleSize)) {
        if (index < successCount) {
          inRange += 1
        }
      }
      return inRange
    }
    const observed = countsOf(trials, categories, () => observe(random))
    const biased = countsOf(trials, categories, () => observe(control))
    const options = { minimumExpectedCount: 5 }
    const fit = chiSquaredGoodnessOfFitTest(observed, probabilities, options)
    const bad = chiSquaredGoodnessOfFitTest(biased, probabilities, options)

    expect(fit.smallestExpectedCount).toBeGreaterThanOrEqual(5)
    assert.isAbove(fit.pValue, ACCEPT_P_VALUE, fitEvidence('sampled subrange count', fit))
    assert.isBelow(bad.pValue, REJECT_P_VALUE, fitEvidence('low-biased subrange count', bad))
  })
})
