import { sampleMean } from 'knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type { HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { sumOfSquares, tPValue } from './internal/t-statistic'
import { assertSample, normalizeAlternative, zeroVarianceError } from './internal/validation'
import type { TTestResult } from './t-test-result'

export interface TwoSampleTTestOptions extends HypothesisTestAlternativeOptions {}
export interface TwoSampleTTestResult extends TTestResult {}

/**
 * Student's pooled-variance t-test of whether two independent samples share a mean, matching
 * `scipy.stats.ttest_ind(first, second, equal_var=True)`. The statistic is `(mean₁ - mean₂) / se`, where `se` uses the
 * pooled variance, with `m + n - 2` degrees of freedom. `greater` tests a first mean above the second. Use
 * `welchTTest` when the variances may differ. Uses O(m + n) time and constant working storage.
 *
 * Constant samples have zero pooled variance. SciPy returns NaN or an infinite statistic there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `TOO_SMALL_SAMPLE` below three pooled values,
 * `NON_FINITE_SAMPLE`, `ZERO_VARIANCE`, or `INVALID_OPTION`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` above 1e5 degrees of freedom.
 */
export function twoSampleTTest(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
  options?: TwoSampleTTestOptions,
): TwoSampleTTestResult {
  assertSample(first, 'first', 1)
  assertSample(second, 'second', 1)
  const alternative = normalizeAlternative(options?.alternative)
  const m = first.length
  const n = second.length

  if (m + n < 3) {
    throw new HypothesisTestInvalidInputError('TOO_SMALL_SAMPLE', 'first and second must hold at least three values')
  }

  const degreesOfFreedom = m + n - 2
  const pooledVariance = (sumOfSquares(first) + sumOfSquares(second)) / degreesOfFreedom

  if (!(pooledVariance > 0)) {
    throw zeroVarianceError('twoSampleTTest')
  }

  const statistic = (sampleMean(first) - sampleMean(second)) / Math.sqrt(pooledVariance * (1 / m + 1 / n))

  return {
    statistic,
    degreesOfFreedom,
    pValue: tPValue(statistic, degreesOfFreedom, alternative),
    method: 'exact',
    alternative,
  }
}
