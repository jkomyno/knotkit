import { describe, expect, it } from 'bun:test'
import { poissonDistribution } from '../../src/poisson-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { scaledLogMassError, tailError } from '../support/accuracy'

describe('poissonDistribution', () => {
  it.each(fixtures.families.poisson.evaluation)(
    'matches reference mass and both tails at $x for $parameters',
    (row) => {
      const distribution = poissonDistribution(row.parameters)
      const tolerance = row.x + 1 >= 1e3 ? 1e-10 : 1e-12

      expect(scaledLogMassError(distribution.logProbability(row.x), Number(row.logValue))).toBeLessThanOrEqual(1)
      const expectedMass = Number(row.value)

      expect(tailError(distribution.probability(row.x), expectedMass)).toBeLessThanOrEqual(
        expectedMass < 1e-100 ? 1e-12 : 1e-13,
      )
      expect(
        tailError(distribution.cumulativeProbability(row.x), Number(row.cumulativeProbability)),
      ).toBeLessThanOrEqual(tolerance)
      expect(tailError(distribution.survivalProbability(row.x), Number(row.survivalProbability))).toBeLessThanOrEqual(
        tolerance,
      )
    },
  )

  it.each(fixtures.families.poisson.quantiles)(
    'returns the first supported outcome reaching $probability for $parameters',
    (row) => {
      const distribution = poissonDistribution(row.parameters)
      const probability = Probability.make(row.probability)
      const outcome = distribution.quantile(probability)

      expect(outcome).toBe(Number(row.value))
      expect(distribution.cumulativeProbability(outcome)).toBeGreaterThanOrEqual(probability)
      expect(distribution.cumulativeProbability(outcome - 1)).toBeLessThan(probability)
    },
  )

  it('round-trips each increasing CDF cutoff through 20', () => {
    const distribution = poissonDistribution({ mean: 3 })

    for (let k = 0; k <= 20; k += 1) {
      const cutoff = distribution.cumulativeProbability(k)

      expect(cutoff).toBeGreaterThan(distribution.cumulativeProbability(k - 1))
      expect(cutoff).toBeLessThan(1)
      expect(distribution.quantile(cutoff)).toBe(k)
    }
  })

  it('computes the third Touchard moment', () => {
    const mean = 7

    expect(poissonDistribution({ mean }).rawMoment(3)).toBe(mean ** 3 + 3 * mean ** 2 + mean)
  })
})
