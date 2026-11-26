import { fDistribution, sampleMean } from 'knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type { HypothesisTestResult } from './hypothesis-test-result'
import { sumOfSquares } from './internal/t-statistic'
import { assertSample, clampPValue, zeroVarianceError } from './internal/validation'

export interface OneWayAnovaResult extends HypothesisTestResult {
  /** The F statistic, the between-group mean square over the within-group mean square. */
  readonly statistic: number
  /** The number of groups minus one. */
  readonly numeratorDegreesOfFreedom: number
  /** The number of observations minus the number of groups. */
  readonly denominatorDegreesOfFreedom: number
  readonly method: 'exact'
}

/**
 * One-way analysis of variance of whether `k >= 2` independent groups share a mean, matching
 * `scipy.stats.f_oneway`. The p-value is the upper tail of the F distribution, so there is no `alternative`. Groups may
 * have different sizes and a group may hold a single value, provided the total exceeds `k`. Uses O(N) time and
 * constant working storage for `N` observations.
 *
 * When every group is constant, the within-group mean square is zero. SciPy returns NaN or an infinite statistic
 * there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `TOO_FEW_GROUPS` below two groups, `EMPTY_SAMPLE`,
 * `TOO_SMALL_SAMPLE` when the observations do not exceed the group count, `NON_FINITE_SAMPLE`, or `ZERO_VARIANCE`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` above 1e5 degrees of freedom.
 */
export function oneWayAnova(groups: ArrayLike<ArrayLike<number>>): OneWayAnovaResult {
  const k = groups.length

  if (!Number.isSafeInteger(k) || k < 2) {
    throw new HypothesisTestInvalidInputError('TOO_FEW_GROUPS', `groups must hold at least two groups, received ${k}`)
  }

  let total = 0

  for (let i = 0; i < k; i += 1) {
    assertSample(groups[i], `groups[${i}]`, 1)
    total += groups[i].length
  }

  if (total <= k) {
    throw new HypothesisTestInvalidInputError(
      'TOO_SMALL_SAMPLE',
      `groups must hold more observations than groups, received ${total} observations in ${k} groups`,
    )
  }

  // The grand mean is a running weighted mean so that large values cannot overflow a sum.
  let grandMean = 0
  let seen = 0
  const means = new Float64Array(k)

  let within = 0

  for (let i = 0; i < k; i += 1) {
    const group = groups[i]

    means[i] = sampleMean(group)
    seen += group.length
    grandMean += ((means[i] - grandMean) * group.length) / seen
    within += sumOfSquares(group)
  }

  let between = 0

  for (let i = 0; i < k; i += 1) {
    between += groups[i].length * (means[i] - grandMean) ** 2
  }

  if (!(within > 0)) {
    throw zeroVarianceError('oneWayAnova')
  }

  const numeratorDegreesOfFreedom = k - 1
  const denominatorDegreesOfFreedom = total - k
  const statistic = between / numeratorDegreesOfFreedom / (within / denominatorDegreesOfFreedom)
  const distribution = fDistribution({ numeratorDegreesOfFreedom, denominatorDegreesOfFreedom })

  return {
    statistic,
    numeratorDegreesOfFreedom,
    denominatorDegreesOfFreedom,
    pValue: clampPValue(distribution.survivalProbability(statistic)),
    method: 'exact',
  }
}
