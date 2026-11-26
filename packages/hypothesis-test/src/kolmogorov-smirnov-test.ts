import type { ContinuousDistribution } from 'knotkit/distribution'
import type { AlternativeHypothesisTestResult, HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { oneSampleKolmogorovPValue, selectStatistic } from './internal/kolmogorov-distribution'
import { copySortedSample, normalizeAlternative } from './internal/validation'

export interface KolmogorovSmirnovTestOptions extends HypothesisTestAlternativeOptions {}

export interface KolmogorovSmirnovTestResult extends AlternativeHypothesisTestResult {
  /** Maximum distance between the empirical CDF and the supplied CDF in the selected direction. */
  readonly statistic: number
}

/**
 * Compare a finite sample with a specified continuous distribution. The greater alternative uses the maximum
 * of empirical CDF minus reference CDF. The less alternative reverses the subtraction. Two-sided uses the larger
 * of the two distances.
 *
 * The sample is copied before sorting. Samples with fewer than 100 observations and no repeated values use the exact
 * null distribution. The asymptotic distribution is used for larger samples and for samples with repeated values.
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
  const sorted = copySortedSample(sample, 'sample')
  const alternative = normalizeAlternative(options?.alternative)
  const n = sorted.length

  let greater = 0
  let less = 0
  let hasRepeatedValues = false

  for (let i = 0; i < n; i += 1) {
    const value = sorted[i]
    const cumulative = distribution.cumulativeProbability(value)

    greater = Math.max(greater, (i + 1) / n - cumulative)
    less = Math.max(less, cumulative - i / n)
    hasRepeatedValues ||= i > 0 && value === sorted[i - 1]
  }

  const statistic = selectStatistic(greater, less, alternative)
  const { pValue, method } = oneSampleKolmogorovPValue(n, statistic, alternative, hasRepeatedValues)

  return { statistic, pValue, method, alternative }
}
