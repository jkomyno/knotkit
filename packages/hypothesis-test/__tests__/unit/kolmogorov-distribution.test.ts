import { describe, expect, it } from 'bun:test'
import { binomialCoefficient } from 'knotkit/combinatorics'
import type { HypothesisTestAlternative } from '../../src/hypothesis-test-result'
import {
  LOG_SQRT_TWO_PI,
  asymptoticSurvival,
  oneSampleExactSurvival,
  twoSampleExactSurvival,
} from '../../src/internal/kolmogorov-distribution'
import fixtures from '../fixtures/reference-values.json'
import { kolmogorovPValueTolerance } from '../support/reference-p-value'

describe('oneSampleExactSurvival', () => {
  it.each(fixtures.oneSampleExact)('matches the $alternative reference at n=$n and D=$statistic', (row) => {
    const expected = Number(row.pValue)
    const actual = oneSampleExactSurvival(row.n, row.statistic, row.alternative as HypothesisTestAlternative)

    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(kolmogorovPValueTolerance(expected, true))
  })
})

describe('oneSampleExactSurvival beyond the support of the statistic', () => {
  it.each(['two-sided', 'less', 'greater'] as const)('returns zero for a %s statistic above one', (alternative) => {
    expect(oneSampleExactSurvival(5, 1.5, alternative)).toBe(0)
  })
})

describe('LOG_SQRT_TWO_PI', () => {
  it('is ln √(2π) correctly rounded', () => {
    expect(LOG_SQRT_TWO_PI).toBe(Number('0.91893853320467274178'))
  })
})

describe('asymptoticSurvival', () => {
  it.each(fixtures.oneSampleAsymptotic)('matches the $alternative reference at n=$n and D=$statistic', (row) => {
    const expected = Number(row.pValue)
    const actual = asymptoticSurvival(Math.sqrt(row.n) * row.statistic, row.alternative as HypothesisTestAlternative)

    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(kolmogorovPValueTolerance(expected, false))
  })
})

describe('twoSampleExactSurvival', () => {
  it('retains the rarest one-sided crossing for samples close to the exact cutoff', () => {
    const expected = 1 / Number(binomialCoefficient(199, 99))
    const actual = twoSampleExactSurvival(99, 100, 9900, 'greater')

    expect(Math.abs(actual / expected - 1)).toBeLessThanOrEqual(1e-10)
  })
})
