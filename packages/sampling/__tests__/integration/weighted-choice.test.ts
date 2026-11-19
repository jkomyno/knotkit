import { factorial, stirlingSecondKindRow } from '@knotkit/combinatorics'
import { Probability, probabilityTableDistribution } from '@knotkit/distribution'
import { chiSquaredGoodnessOfFitTest } from '@knotkit/hypothesis-test'
import { type RandomSource, splitmix32, uniformInt } from '@knotkit/prng'
import { weightedChoice } from 'src'
import { assert } from 'vitest'
import { ACCEPT_P_VALUE, REJECT_P_VALUE, STUDY_SEED, countsOf, fitEvidence } from './helpers/fit'

describe('weightedChoice', () => {
  // The unit suite exercises exact scripted boundaries. These studies check weights and accumulated
  // distinct counts from longer seeded streams.
  it('fits the equal-weight occupancy law and rejects an unreachable index', () => {
    const categories = 20
    const draws = 30
    const weights = Array<number>(categories).fill(1)
    const values = Array.from({ length: categories }, (_, index) => index + 1)
    const partitions = stirlingSecondKindRow(draws)
    const outcomes = BigInt(categories) ** BigInt(draws)
    const arrangements = factorial(categories)
    const probabilities = values.map((distinct) => {
      const choices = (partitions[distinct] * arrangements) / factorial(categories - distinct)
      return Probability.make(Number(choices) / Number(outcomes))
    })
    const law = probabilityTableDistribution({ values, probabilities })
    const random = splitmix32(STUDY_SEED)
    const controlRandom = splitmix32(STUDY_SEED)
    // The control returns a midpoint in one of the first 19 equal-weight intervals.
    // P(distinct <= 15) is 0.56630 under this control and 0.43394 under the null.
    const control = () => (uniformInt(controlRandom, categories - 1) + 0.5) / categories
    const trials = 8_192
    const observe = (source: RandomSource): number => {
      const selected = new Set<number>()
      for (let i = 0; i < draws; i += 1) {
        selected.add(weightedChoice(source, weights))
      }
      return selected.size - 1
    }
    const observed = countsOf(trials, categories, () => observe(random))
    const biased = countsOf(trials, categories, () => observe(control))
    const options = { minimumExpectedCount: 5 }
    const fit = chiSquaredGoodnessOfFitTest(observed, law.parameters.probabilities, options)
    const bad = chiSquaredGoodnessOfFitTest(biased, law.parameters.probabilities, options)

    expect(fit.smallestExpectedCount).toBeGreaterThanOrEqual(5)
    assert.isAbove(fit.pValue, ACCEPT_P_VALUE, fitEvidence('equal-weight occupancy', fit))
    assert.isBelow(bad.pValue, REJECT_P_VALUE, fitEvidence('unreachable index occupancy', bad))
  })

  it('fits unequal weights with the rare category pooled and rejects a constant source', () => {
    const weights = [1, 2, 3, 4, 1e-6]
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    const probabilities = weights.map((weight) => Probability.make(weight / total))
    const random = splitmix32(STUDY_SEED)
    // Index zero has null probability 1/10.000001. A constant zero word selects it on every trial.
    const trials = 256
    const observed = countsOf(trials, weights.length, () => weightedChoice(random, weights))
    const biased = countsOf(trials, weights.length, () => weightedChoice(() => 0, weights))
    const options = { minimumExpectedCount: 5 }
    const fit = chiSquaredGoodnessOfFitTest(observed, probabilities, options)
    const bad = chiSquaredGoodnessOfFitTest(biased, probabilities, options)

    expect(fit.smallestExpectedCount).toBeGreaterThanOrEqual(5)
    expect(fit.degreesOfFreedom).toBe(weights.length - 2)
    assert.isAbove(fit.pValue, ACCEPT_P_VALUE, fitEvidence('unequal-weight frequencies', fit))
    assert.isBelow(bad.pValue, REJECT_P_VALUE, fitEvidence('constant source frequencies', bad))
  })
})
