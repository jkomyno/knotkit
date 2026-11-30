import { describe, expect, it } from 'bun:test'
import { scriptedRandomSource } from 'knotkit/testing'
import { PROBABILITY_TABLE_SUM_TOLERANCE, Probability } from '../../src'
import { probabilityTableDistribution } from '../../src/probability-table-distribution'
import fixtures from '../fixtures/reference-values.json'
import { invalidInput } from '../support/errors'

const probability = Probability.make

describe('probabilityTableDistribution', () => {
  it.each(fixtures.families.probabilityTable.evaluation)('evaluates the table at $x', (row) => {
    const law = probabilityTableDistribution({
      values: row.parameters.values,
      probabilities: row.parameters.probabilities.map(probability),
    })

    expect(law.probability(row.x)).toBe<unknown>(Number(row.value))
    expect(law.logProbability(row.x)).toBe(Number(row.logValue))
    expect(law.cumulativeProbability(row.x)).toBe<unknown>(Number(row.cumulativeProbability))
    expect(law.survivalProbability(row.x)).toBe<unknown>(Number(row.survivalProbability))
  })

  it.each(fixtures.families.probabilityTable.quantiles)('inverts the table at $probability', (row) => {
    const law = probabilityTableDistribution({
      values: row.parameters.values,
      probabilities: row.parameters.probabilities.map(probability),
    })

    expect(law.quantile(probability(row.probability))).toBe(Number(row.value))
  })

  it('rejects a table whose probabilities total 0.9', () => {
    expect(() =>
      probabilityTableDistribution({ values: [1, 2], probabilities: [probability(0.4), probability(0.5)] }),
    ).toThrowError(
      expect.objectContaining({
        code: 'INVALID_TABLE',
        message: `probabilityTableDistribution: probabilities must sum to one within ${PROBABILITY_TABLE_SUM_TOLERANCE}, received a total of 0.9`,
      }),
    )
  })

  it.each([
    [[], []],
    [[1, 3], [0.5]],
    [
      [3, 1],
      [0.5, 0.5],
    ],
    [
      [1, 1],
      [0.5, 0.5],
    ],
    [
      [1, NaN],
      [0.5, 0.5],
    ],
    [
      [1, Infinity],
      [0.5, 0.5],
    ],
    [
      [1, 2],
      [-0.5, 1.5],
    ],
  ])('rejects invalid rows %j and %j', (values, probabilities) => {
    expect(() =>
      probabilityTableDistribution({
        values,
        probabilities: probabilities.map((value) => value as Probability),
      }),
    ).toThrowError(invalidInput('INVALID_TABLE'))
  })

  it('copies its parameters, computes moments, and draws from the copied table', () => {
    const values = [1, 2, 3]
    const probabilities = [probability(0.5), probability(0.25), probability(0.25)]
    const law = probabilityTableDistribution({ values, probabilities })

    values[0] = -99
    probabilities[0] = probability(0)
    expect(law.parameters.values).toEqual([1, 2, 3])
    expect(law.mean).toBe(1.75)
    expect(law.variance).toBe(0.6875)
    expect(law.rawMoment(0)).toBe(1)
    expect(law.rawMoment(1)).toBe(law.mean)
    expect(law.rawMoment(2)).toBe(3.75)
    const random = scriptedRandomSource([0, 0])

    expect(law.draw(random.source)).toBe(1)
    expect(random.drawsConsumed()).toBe(2)
  })

  it('uses the first crossing even when there is a zero-mass plateau', () => {
    const law = probabilityTableDistribution({ values: [1, 2, 3, 4], probabilities: [0.5, 0, 0.5, 0].map(probability) })

    expect(law.support).toEqual({ lowerBound: 1, upperBound: 3 })
    expect(law.quantile(probability(0.5))).toBe(1)
    expect(law.quantile(probability(0.5 + 2 ** -53))).toBe(3)
    expect(law.quantile(probability(1))).toBe(3)
  })

  it('keeps a small upper tail and preserves the caller’s masses', () => {
    const law = probabilityTableDistribution({ values: [1, 2], probabilities: [1, 1e-40].map(probability) })

    expect(law.probability(2)).toBe<unknown>(1e-40)
    expect(law.survivalProbability(1)).toBe<unknown>(1e-40)
    expect(law.cumulativeProbability(2)).toBe<unknown>(1)
    expect(() => law.logProbability(NaN)).toThrowError(invalidInput('INVALID_ARGUMENT'))
  })

  it('retains a finite odd moment when individually overflowing terms cancel', () => {
    const law = probabilityTableDistribution({
      values: [-1e150, 1e40, 1e150],
      probabilities: [0.25, 0.5, 0.25].map(probability),
    })

    expect(law.rawMoment(3) / 5e119).toBeCloseTo(1, 14)
  })
})
