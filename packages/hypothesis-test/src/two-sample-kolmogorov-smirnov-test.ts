import type { AlternativeHypothesisTestResult, HypothesisTestAlternative } from './hypothesis-test-result'
import { asymptoticSurvival, selectDistance, twoSampleExactSurvival } from './internal/kolmogorov-distribution'
import { assertSample, clampPValue, normalizeAlternative } from './internal/validation'

/** The alternative hypothesis for a two-sample Kolmogorov–Smirnov test. */
export interface TwoSampleKolmogorovSmirnovTestOptions {
  /** Use both distances by default, or select the lower or upper deviation. */
  readonly alternative?: HypothesisTestAlternative
}

export interface TwoSampleKolmogorovSmirnovTestResult extends AlternativeHypothesisTestResult {
  /** Maximum distance between the two empirical CDFs in the selected direction. */
  readonly statistic: number
}

/**
 * Compare the empirical CDFs of two finite samples. The greater alternative takes the first sample's CDF minus the
 * second's. The less alternative reverses the subtraction. Two-sided uses the larger of the two distances.
 *
 * Both samples are copied before sorting. The exact null law is used when the product of the sample sizes is below
 * 10,000 and the pooled sample has no ties. The asymptotic law is used in other cases.
 *
 * Sorting and merging take O(m log m + n log n) time and O(m + n) space. The exact null law adds O(mn) work.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `NON_FINITE_SAMPLE`, or `INVALID_OPTION`.
 */
export function twoSampleKolmogorovSmirnovTest(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
  options?: TwoSampleKolmogorovSmirnovTestOptions,
): TwoSampleKolmogorovSmirnovTestResult {
  assertSample(first, 'first')
  assertSample(second, 'second')
  const alternative = normalizeAlternative(options?.alternative)
  const sortedFirst = Float64Array.from(first).toSorted()
  const sortedSecond = Float64Array.from(second).toSorted()
  const firstSize = sortedFirst.length
  const secondSize = sortedSecond.length
  let i = 0
  let j = 0
  let greater = 0
  let less = 0
  let ties = false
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
    ties ||= i - previousI + j - previousJ > 1
    const difference = i * secondSize - j * firstSize
    greater = Math.max(greater, difference)
    less = Math.max(less, -difference)
  }

  const distance = selectDistance(greater, less, alternative)
  const pairCount = firstSize * secondSize
  const statistic = distance / pairCount
  const exact = pairCount < 10_000 && !ties
  const survival = exact
    ? twoSampleExactSurvival(firstSize, secondSize, distance, alternative)
    : asymptoticSurvival(Math.sqrt(pairCount / (firstSize + secondSize)) * statistic, alternative)
  return { statistic, pValue: clampPValue(survival), method: exact ? 'exact' : 'asymptotic', alternative }
}
