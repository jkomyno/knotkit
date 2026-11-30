import { describe, expect, it } from 'bun:test'
import { binomialDistribution } from '../../src/binomial-distribution'
import { Probability } from '../../src/probability'
import fixtures from '../fixtures/reference-values.json'
import { scaledLogMassError, tailError } from '../support/accuracy'

describe('binomialDistribution', () => {
  it.each(fixtures.families.binomial.evaluation)(
    'matches reference mass and both tails at $x for $parameters',
    (row) => {
      const distribution = binomialDistribution({
        ...row.parameters,
        successProbability: Probability.make(row.parameters.successProbability),
      })
      const tolerance = Math.min(row.x + 1, row.parameters.trials - row.x) >= 1e3 ? 1e-10 : 5e-12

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

  it.each(fixtures.families.binomial.quantiles)(
    'returns the first supported outcome reaching $probability for $parameters',
    (row) => {
      const distribution = binomialDistribution({
        ...row.parameters,
        successProbability: Probability.make(row.parameters.successProbability),
      })
      const probability = Probability.make(row.probability)
      const outcome = distribution.quantile(probability)

      expect(outcome).toBe(Number(row.value))
      expect(distribution.cumulativeProbability(outcome)).toBeGreaterThanOrEqual(probability)
      expect(distribution.cumulativeProbability(outcome - 1)).toBeLessThan(probability)
    },
  )

  it('rejects a fractional trial count and states the range', () => {
    expect(() => binomialDistribution({ trials: 2.5, successProbability: Probability.make(0.3) })).toThrowError(
      expect.objectContaining({
        code: 'INVALID_PARAMETER',
        message: 'binomialDistribution: trials must be an integer in [0, 200000], received 2.5',
      }),
    )
  })

  it('gives no mass to non-integer counts and floors the CDF argument', () => {
    const distribution = binomialDistribution({ trials: 10, successProbability: Probability.make(0.3) })

    expect(distribution.probability(2.5)).toBe<unknown>(0)
    expect(distribution.cumulativeProbability(2.5)).toBe(distribution.cumulativeProbability(2))
  })
})
