import { describe, expect, it } from 'bun:test'
import { hypergeometricDistribution } from '../../src/hypergeometric-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { scaledLogMassError, tailError } from '../support/accuracy'

describe('hypergeometricDistribution', () => {
  it.each(fixtures.families.hypergeometric.evaluation)(
    'matches reference mass and both tails at $x for $parameters',
    (row) => {
      const distribution = hypergeometricDistribution(row.parameters)
      const tolerance = 1e-12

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

  it.each(fixtures.families.hypergeometric.quantiles)(
    'returns the first supported outcome reaching $probability for $parameters',
    (row) => {
      const distribution = hypergeometricDistribution(row.parameters)
      const probability = Probability.make(row.probability)
      const outcome = distribution.quantile(probability)

      expect(outcome).toBe(Number(row.value))
      expect(distribution.cumulativeProbability(outcome)).toBeGreaterThanOrEqual(probability)
      expect(distribution.cumulativeProbability(outcome - 1)).toBeLessThan(probability)
    },
  )
})
