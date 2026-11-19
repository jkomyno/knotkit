import { type Probability, chiSquaredDistribution } from '@knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type { HypothesisTestResult } from './hypothesis-test-result'
import { poolExpectedCounts } from './internal/pooling'
import { assertCount } from './internal/validation'

const PROBABILITY_SUM_TOLERANCE = 1e-12

/** Degrees-of-freedom adjustment and optional pooling threshold. */
export interface ChiSquaredGoodnessOfFitTestOptions {
  /** Number of fitted parameters deducted from the degrees of freedom. Defaults to zero. */
  readonly estimatedParameterCount?: number
  /** Pool adjacent categories to reach this expected count. Zero disables pooling. */
  readonly minimumExpectedCount?: number
}

/** Pearson’s chi-squared goodness-of-fit result. */
export interface ChiSquaredGoodnessOfFitTestResult extends HypothesisTestResult {
  /** Sum of squared observed-minus-expected count differences divided by the respective expectations. */
  readonly statistic: number
  readonly method: 'asymptotic'
  /** Retained categories minus one minus the fitted parameter count. */
  readonly degreesOfFreedom: number
  /** Smallest expected count among retained categories after any pooling. */
  readonly minimumExpectedCount: number
}

/**
 * Compare category counts against probabilities scaled by the observed total. The probability sum must lie within
 * 1e-12 of one. The calculation preserves the supplied probabilities. It drops categories with two zero counts
 * and returns a zero p-value when any positive observation has zero expectation.
 *
 * Pooling works inward from both tails and merges any remaining low interior categories toward larger indices.
 * The p-value is the upper tail of the asymptotic chi-squared distribution. Time and working storage are linear
 * in the category count.
 *
 * @throws {HypothesisTestInvalidInputError} With `INVALID_COUNT` for an invalid count or unsafe total,
 * `LENGTH_MISMATCH`, `TOO_FEW_CATEGORIES`, `INVALID_PROBABILITIES`, `ZERO_TOTAL_COUNT`,
 * `INVALID_OPTION` for an invalid pooling threshold, or `INVALID_DEGREES_OF_FREEDOM`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` when the degrees of freedom exceed the supported maximum.
 */
export function chiSquaredGoodnessOfFitTest(
  observed: ArrayLike<number>,
  probabilities: ArrayLike<Probability>,
  { estimatedParameterCount = 0, minimumExpectedCount = 0 }: ChiSquaredGoodnessOfFitTestOptions = {},
): ChiSquaredGoodnessOfFitTestResult {
  const length = observed.length
  if (length !== probabilities.length) {
    throw new HypothesisTestInvalidInputError('LENGTH_MISMATCH', 'observed and probabilities must have the same length')
  }
  if (!Number.isSafeInteger(length) || length < 2) {
    throw new HypothesisTestInvalidInputError(
      'TOO_FEW_CATEGORIES',
      'category length must be a safe integer of at least two',
    )
  }
  assertCount(estimatedParameterCount, 'estimatedParameterCount')
  if (!Number.isFinite(minimumExpectedCount) || minimumExpectedCount < 0) {
    throw new HypothesisTestInvalidInputError('INVALID_OPTION', 'minimumExpectedCount must be finite and nonnegative')
  }

  const inputs: { count: number; probability: number }[] = []
  let total = 0
  let probabilityTotal = 0
  let correction = 0
  let impossibleObservation = false
  for (let i = 0; i < length; i += 1) {
    const count = observed[i]
    const probability = probabilities[i]
    assertCount(count, `observed[${i}]`)
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new HypothesisTestInvalidInputError('INVALID_PROBABILITIES', `probabilities[${i}] must lie in [0, 1]`)
    }
    total += count
    const term = probability - correction
    const next = probabilityTotal + term
    correction = next - probabilityTotal - term
    probabilityTotal = next
    if (count !== 0 || probability !== 0) {
      impossibleObservation ||= probability === 0
      inputs.push({ count, probability })
    }
  }
  assertCount(total, 'observed total')
  if (total === 0) {
    throw new HypothesisTestInvalidInputError('ZERO_TOTAL_COUNT', 'observations must have a positive total')
  }
  if (Math.abs(probabilityTotal - 1) > PROBABILITY_SUM_TOLERANCE) {
    throw new HypothesisTestInvalidInputError('INVALID_PROBABILITIES', 'probabilities must sum to one')
  }

  const categories = inputs.map(({ count, probability }) => ({ observed: count, expected: total * probability }))
  const pooled = poolExpectedCounts(categories, minimumExpectedCount)
  const degreesOfFreedom = pooled.length - 1 - estimatedParameterCount
  if (degreesOfFreedom < 1) {
    throw new HypothesisTestInvalidInputError(
      'INVALID_DEGREES_OF_FREEDOM',
      'at least one degree of freedom must remain after pooling and deducting fitted parameters',
    )
  }
  const distribution = chiSquaredDistribution({ degreesOfFreedom })

  let statistic = impossibleObservation ? Infinity : 0
  let smallestExpected = Infinity
  for (const category of pooled) {
    if (category.expected > 0) {
      const difference = category.observed - category.expected
      statistic += difference * (difference / category.expected)
    }
    smallestExpected = Math.min(smallestExpected, category.expected)
  }

  return {
    statistic,
    degreesOfFreedom,
    minimumExpectedCount: smallestExpected,
    method: 'asymptotic',
    pValue: distribution.survivalProbability(statistic),
  }
}
