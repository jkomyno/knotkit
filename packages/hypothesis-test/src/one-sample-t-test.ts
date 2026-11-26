import { sampleMean, sampleVariance } from 'knotkit/distribution'
import type { HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { tPValue } from './internal/t-statistic'
import { assertFiniteValue, assertSample, normalizeAlternative, zeroVarianceError } from './internal/validation'
import type { TTestResult } from './t-test-result'

export interface OneSampleTTestOptions extends HypothesisTestAlternativeOptions {}
export interface OneSampleTTestResult extends TTestResult {}

/**
 * Student's t-test of whether a sample's mean equals `expectedMean`, matching `scipy.stats.ttest_1samp`. The statistic
 * is `(mean - expectedMean) / sqrt(variance / n)` with `n - 1` degrees of freedom. `greater` tests a mean above
 * `expectedMean`. Uses O(n) time and constant working storage.
 *
 * A constant sample has zero variance. SciPy returns NaN or an infinite statistic there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `TOO_SMALL_SAMPLE` below two values,
 * `NON_FINITE_SAMPLE` (also for a non-finite `expectedMean`), `ZERO_VARIANCE`, or `INVALID_OPTION`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` above 1e5 degrees of freedom.
 */
export function oneSampleTTest(
  sample: ArrayLike<number>,
  expectedMean: number,
  options?: OneSampleTTestOptions,
): OneSampleTTestResult {
  assertSample(sample, 'sample', 2)
  assertFiniteValue(expectedMean, 'expectedMean')
  const alternative = normalizeAlternative(options?.alternative)
  const n = sample.length
  const variance = sampleVariance(sample)

  if (!(variance > 0)) {
    throw zeroVarianceError('oneSampleTTest')
  }

  const statistic = (sampleMean(sample) - expectedMean) / Math.sqrt(variance / n)
  const degreesOfFreedom = n - 1

  return {
    statistic,
    degreesOfFreedom,
    pValue: tPValue(statistic, degreesOfFreedom, alternative),
    method: 'exact',
    alternative,
  }
}
