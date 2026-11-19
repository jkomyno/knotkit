import { binomialCoefficient } from '@knotkit/combinatorics'
import type { HypothesisTestAlternative } from '../../src/hypothesis-test-result'
import {
  asymptoticSurvival,
  oneSampleExactSurvival,
  twoSampleExactSurvival,
} from '../../src/internal/kolmogorov-distribution'
import fixtures from '../fixtures/reference-values.json'

describe('oneSampleExactSurvival', () => {
  it.each(fixtures.oneSampleExact)('matches the $alternative reference at n=$n and D=$statistic', (row) => {
    const expected = Number(row.pValue)
    const actual = oneSampleExactSurvival(row.n, row.statistic, row.alternative as HypothesisTestAlternative)
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(expected < 1e-5 ? 1e-15 : expected * 1e-10)
  })
})

describe('asymptoticSurvival', () => {
  it.each(fixtures.oneSampleAsymptotic)('matches the $alternative reference at n=$n and D=$statistic', (row) => {
    const expected = Number(row.pValue)
    const actual = asymptoticSurvival(Math.sqrt(row.n) * row.statistic, row.alternative as HypothesisTestAlternative)
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(expected * 1e-10)
  })
})

describe('twoSampleExactSurvival', () => {
  it('retains the rarest one-sided crossing for samples close to the exact cutoff', () => {
    const expected = 1 / Number(binomialCoefficient(199, 99))
    const actual = twoSampleExactSurvival(99, 100, 9900, 'greater')
    expect(Math.abs(actual / expected - 1)).toBeLessThanOrEqual(1e-10)
  })
})
