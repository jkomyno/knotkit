import type { ContinuousDistribution } from '@knotkit/distribution'
import type { AlternativeHypothesisTestResult, HypothesisTestAlternative } from './hypothesis-test-result'
import { asymptoticSurvival, oneSampleExactSurvival, selectDistance } from './internal/kolmogorov-distribution'
import { assertSample, clampPValue, normalizeAlternative } from './internal/validation'

/** The alternative hypothesis for a one-sample Kolmogorov–Smirnov test. */
export interface KolmogorovSmirnovTestOptions {
  /** Use both distances by default, or select the lower or upper deviation. */
  readonly alternative?: HypothesisTestAlternative
}

export interface KolmogorovSmirnovTestResult extends AlternativeHypothesisTestResult {
  /** Maximum distance between the empirical CDF and the supplied CDF in the selected direction. */
  readonly statistic: number
}

/**
 * Compare a finite sample with a specified continuous distribution. The greater alternative uses the maximum
 * of empirical CDF minus reference CDF. The less alternative reverses the subtraction. Two-sided uses the larger
 * of the two distances.
 *
 * The sample is copied before sorting. Samples with fewer than 100 observations and no ties use the exact null law.
 * The asymptotic law is used for larger samples and for samples with ties.
 *
 * Sorting uses O(n log n) time and O(n) space. The exact two-sided matrix has dimension O(n·statistic) and uses
 * O(log n) matrix products. Other exact tails use O(n) terms.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `NON_FINITE_SAMPLE`, or `INVALID_OPTION`.
 */
export function kolmogorovSmirnovTest(
  sample: ArrayLike<number>,
  distribution: ContinuousDistribution,
  options?: KolmogorovSmirnovTestOptions,
): KolmogorovSmirnovTestResult {
  assertSample(sample, 'sample')
  const alternative = normalizeAlternative(options?.alternative)
  const sorted = Float64Array.from(sample).toSorted()
  const n = sorted.length
  let greater = 0
  let less = 0
  let ties = false
  for (let i = 0; i < n; i += 1) {
    const value = sorted[i]
    const cumulative = distribution.cumulativeProbability(value)
    greater = Math.max(greater, (i + 1) / n - cumulative)
    less = Math.max(less, cumulative - i / n)
    ties ||= i > 0 && value === sorted[i - 1]
  }

  const statistic = selectDistance(greater, less, alternative)
  const exact = n < 100 && !ties
  const survival = exact
    ? oneSampleExactSurvival(n, statistic, alternative)
    : asymptoticSurvival(Math.sqrt(n) * statistic, alternative)
  return { statistic, pValue: clampPValue(survival), method: exact ? 'exact' : 'asymptotic', alternative }
}
