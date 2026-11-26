import { chiSquaredDistribution } from 'knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type { HypothesisTestResult } from './hypothesis-test-result'
import { averageRanks } from './internal/ranks'
import { assertSample, clampPValue, zeroVarianceError } from './internal/validation'

export interface KruskalWallisTestResult extends HypothesisTestResult {
  /** The tie-corrected H statistic. */
  readonly statistic: number
  /** The number of groups minus one. */
  readonly degreesOfFreedom: number
  readonly method: 'asymptotic'
}

/**
 * Kruskal-Wallis H-test of whether `k >= 2` independent groups come from the same distribution, matching
 * `scipy.stats.kruskal`. The p-value is the upper tail of the chi-squared distribution with `k - 1` degrees of freedom,
 * so there is no `alternative`, and it is an approximation that is unreliable for groups of fewer than about five
 * values. Uses `O(N log N)` time and `O(N)` space for `N` observations.
 *
 * When every observation is equal the tie correction is zero. SciPy returns NaN there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `TOO_FEW_GROUPS` below two groups, `EMPTY_SAMPLE`,
 * `NON_FINITE_SAMPLE`, or `ZERO_VARIANCE`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` above the supported number of groups.
 */
export function kruskalWallisTest(groups: ArrayLike<ArrayLike<number>>): KruskalWallisTestResult {
  const k = groups.length

  if (!Number.isSafeInteger(k) || k < 2) {
    throw new HypothesisTestInvalidInputError('TOO_FEW_GROUPS', `groups must hold at least two groups, received ${k}`)
  }

  let total = 0

  for (let i = 0; i < k; i += 1) {
    assertSample(groups[i], `groups[${i}]`, 1)
    total += groups[i].length
  }

  const pooled = new Float64Array(total)

  let offset = 0

  for (let i = 0; i < k; i += 1) {
    const group = groups[i]

    for (let j = 0; j < group.length; j += 1) {
      pooled[offset + j] = group[j]
    }

    offset += group.length
  }

  const { ranks, tieTerm } = averageRanks(pooled)
  const correction = 1 - tieTerm / (total ** 3 - total)

  if (!(correction > 0)) {
    throw zeroVarianceError('kruskalWallisTest')
  }

  let weighted = 0
  offset = 0

  for (let i = 0; i < k; i += 1) {
    const size = groups[i].length

    let rankSum = 0

    for (let j = 0; j < size; j += 1) {
      rankSum += ranks[offset + j]
    }

    weighted += (rankSum * rankSum) / size
    offset += size
  }

  const statistic = ((12 / (total * (total + 1))) * weighted - 3 * (total + 1)) / correction
  const degreesOfFreedom = k - 1

  return {
    statistic,
    degreesOfFreedom,
    pValue: clampPValue(chiSquaredDistribution({ degreesOfFreedom }).survivalProbability(statistic)),
    method: 'asymptotic',
  }
}
