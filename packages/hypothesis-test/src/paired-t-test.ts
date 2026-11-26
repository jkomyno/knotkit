import { HypothesisTestInvalidInputError } from './errors'
import type { HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { oneSampleTTest } from './one-sample-t-test'
import { assertSample } from './internal/validation'
import type { TTestResult } from './t-test-result'

export interface PairedTTestOptions extends HypothesisTestAlternativeOptions {}
export interface PairedTTestResult extends TTestResult {}

/**
 * Paired-sample t-test of whether the mean of `first[i] - second[i]` is zero, matching `scipy.stats.ttest_rel`. It is
 * `oneSampleTTest` of the differences against zero. `greater` tests a first mean above the second. Uses O(n) time and
 * space.
 *
 * Constant differences have zero variance. SciPy returns NaN or an infinite statistic there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `LENGTH_MISMATCH`, `TOO_SMALL_SAMPLE` below two
 * pairs, `NON_FINITE_SAMPLE` (also when a difference overflows), `ZERO_VARIANCE`, or `INVALID_OPTION`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` above 1e5 degrees of freedom.
 */
export function pairedTTest(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
  options?: PairedTTestOptions,
): PairedTTestResult {
  assertSample(first, 'first', 1)
  assertSample(second, 'second', 1)

  if (first.length !== second.length) {
    throw new HypothesisTestInvalidInputError(
      'LENGTH_MISMATCH',
      `first and second must have equal length, received ${first.length} and ${second.length}`,
    )
  }

  const differences = new Float64Array(first.length)

  for (let i = 0; i < differences.length; i += 1) {
    differences[i] = first[i] - second[i]
  }

  assertSample(differences, 'differences', 2)
  return oneSampleTTest(differences, 0, options)
}
