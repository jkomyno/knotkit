import type { AlternativeHypothesisTestResult, HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { selectStatistic, twoSampleKolmogorovPValue } from './internal/kolmogorov-distribution'
import { copySortedSample, normalizeAlternative } from './internal/validation'

export interface TwoSampleKolmogorovSmirnovTestOptions extends HypothesisTestAlternativeOptions {}

export interface TwoSampleKolmogorovSmirnovTestResult extends AlternativeHypothesisTestResult {
  /** Maximum distance between the two empirical CDFs in the selected direction. */
  readonly statistic: number
}

/**
 * Compare the empirical CDFs of two finite samples. The greater alternative takes the first sample's CDF minus the
 * second's. The less alternative reverses the subtraction. Two-sided uses the larger of the two distances.
 *
 * Both samples are copied before sorting. The exact null distribution is used when the product of the sample sizes is
 * below 10,000 and the pooled sample has no repeated values. The asymptotic distribution is used in other cases.
 *
 * Sorting and merging take O(m log m + n log n) time and O(m + n) space. The exact null distribution adds O(mn) work.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `NON_FINITE_SAMPLE`, or `INVALID_OPTION`.
 */
export function twoSampleKolmogorovSmirnovTest(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
  options?: TwoSampleKolmogorovSmirnovTestOptions,
): TwoSampleKolmogorovSmirnovTestResult {
  const sortedFirst = copySortedSample(first, 'first')
  const sortedSecond = copySortedSample(second, 'second')
  const alternative = normalizeAlternative(options?.alternative)
  const firstSize = sortedFirst.length
  const secondSize = sortedSecond.length

  let i = 0
  let j = 0
  let greater = 0
  let less = 0
  let hasRepeatedValues = false

  while (i < firstSize || j < secondSize) {
    const value = Math.min(sortedFirst[i] ?? Infinity, sortedSecond[j] ?? Infinity)
    const previousI = i
    const previousJ = j

    while (sortedFirst[i] === value) {
      i += 1
    }

    while (sortedSecond[j] === value) {
      j += 1
    }

    hasRepeatedValues ||= i - previousI + j - previousJ > 1
    const difference = i * secondSize - j * firstSize

    greater = Math.max(greater, difference)
    less = Math.max(less, -difference)
  }

  const scaledDistance = selectStatistic(greater, less, alternative)
  const statistic = scaledDistance / (firstSize * secondSize)
  const { pValue, method } = twoSampleKolmogorovPValue(
    firstSize,
    secondSize,
    scaledDistance,
    alternative,
    hasRepeatedValues,
  )

  return { statistic, pValue, method, alternative }
}
