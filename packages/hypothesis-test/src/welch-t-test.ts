import { sampleMean, sampleVariance } from 'knotkit/distribution'
import type { HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { tPValue } from './internal/t-statistic'
import { assertSample, normalizeAlternative, zeroVarianceError } from './internal/validation'
import type { TTestResult } from './t-test-result'

export interface WelchTTestOptions extends HypothesisTestAlternativeOptions {}
export interface WelchTTestResult extends TTestResult {}

/**
 * Welch's unequal-variance t-test of whether two independent samples share a mean, matching
 * `scipy.stats.ttest_ind(first, second, equal_var=False)`. The statistic is `(mean₁ - mean₂) / sqrt(s₁²/m + s₂²/n)`,
 * and the degrees of freedom follow Welch–Satterthwaite, so they are usually fractional. `greater` tests a first mean
 * above the second. Uses O(m + n) time and constant working storage.
 *
 * Two constant samples have zero standard error. SciPy returns NaN or an infinite statistic there; this function
 * throws. One constant sample alongside a varying one is accepted.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `TOO_SMALL_SAMPLE` below two values in either sample,
 * `NON_FINITE_SAMPLE`, `ZERO_VARIANCE`, or `INVALID_OPTION`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` above 1e5 degrees of freedom.
 */
export function welchTTest(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
  options?: WelchTTestOptions,
): WelchTTestResult {
  assertSample(first, 'first', 2)
  assertSample(second, 'second', 2)
  const alternative = normalizeAlternative(options?.alternative)
  const m = first.length
  const n = second.length
  const firstTerm = sampleVariance(first) / m
  const secondTerm = sampleVariance(second) / n
  const variance = firstTerm + secondTerm

  if (!(variance > 0)) {
    throw zeroVarianceError('welchTTest')
  }

  const statistic = (sampleMean(first) - sampleMean(second)) / Math.sqrt(variance)
  const degreesOfFreedom = variance ** 2 / (firstTerm ** 2 / (m - 1) + secondTerm ** 2 / (n - 1))

  return {
    statistic,
    degreesOfFreedom,
    pValue: tPValue(statistic, degreesOfFreedom, alternative),
    method: 'exact',
    alternative,
  }
}
