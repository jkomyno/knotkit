import { describe, expect, it } from 'bun:test'
import { geometricDistribution } from '../../src/geometric-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { scaledLogMassError, tailError } from '../support/accuracy'

describe('geometricDistribution', () => {
  it.each(fixtures.families.geometric.evaluation)(
    'matches reference mass and both tails at $x for $parameters',
    (row) => {
      const distribution = geometricDistribution({
        successProbability: Probability.make(row.parameters.successProbability),
      })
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

  it.each(fixtures.families.geometric.quantiles)(
    'returns the first supported outcome reaching $probability for $parameters',
    (row) => {
      const distribution = geometricDistribution({
        successProbability: Probability.make(row.parameters.successProbability),
      })
      const probability = Probability.make(row.probability)
      const outcome = distribution.quantile(probability)

      expect(outcome).toBe(Number(row.value))
      expect(distribution.cumulativeProbability(outcome)).toBeGreaterThanOrEqual(probability)
      expect(distribution.cumulativeProbability(outcome - 1)).toBeLessThan(probability)
    },
  )

  it('reports the first public cutoff for a probability on a rounded plateau', () => {
    const distribution = geometricDistribution({ successProbability: Probability.make(1e-8) })
    const cutoff = distribution.cumulativeProbability(3_200_000_000)
    const first = distribution.quantile(cutoff)

    expect(first).toBeLessThan(3_200_000_000)
    expect(distribution.cumulativeProbability(first)).toBe(cutoff)
    expect(distribution.cumulativeProbability(first - 1)).toBeLessThan(cutoff)
  })
})
