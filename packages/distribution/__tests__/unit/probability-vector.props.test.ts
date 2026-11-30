import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { DistributionInvalidInputError } from '../../src/errors'
import type { Probability } from '../../src/probability'
import { probabilityTableDistribution } from '../../src/probability-table-distribution'
import { PROBABILITY_TABLE_SUM_TOLERANCE, isProbabilityVector } from '../../src/probability-vector'

function tableAccepts(probabilities: readonly number[]): boolean {
  try {
    probabilityTableDistribution({
      values: probabilities.map((_, index) => index),
      probabilities: probabilities as readonly Probability[],
    })
    return true
  } catch (error) {
    if (error instanceof DistributionInvalidInputError) {
      return false
    }

    throw error
  }
}

const normalized = fc
  .array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 16 })
  .map((weights) => {
    const total = weights.reduce((sum, weight) => sum + weight, 0)

    return total > 0 ? weights.map((weight) => weight / total) : weights
  })

const vectors = fc.oneof(
  normalized,
  fc
    .tuple(normalized, fc.integer({ min: -8, max: 8 }))
    .map(([values, step]) => [values[0] + (step * PROBABILITY_TABLE_SUM_TOLERANCE) / 2, ...values.slice(1)]),
  fc.array(fc.double(), { maxLength: 8 }),
)

describe('isProbabilityVector', () => {
  it('accepts exactly the masses probabilityTableDistribution accepts', () => {
    fc.assert(
      fc.property(vectors, (values) => {
        expect(isProbabilityVector(values)).toBe(tableAccepts(values))
      }),
    )
  })
})
