import { normalDistribution } from 'knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type {
  AlternativeHypothesisTestResult,
  HypothesisTestAlternativeOptions,
  HypothesisTestMethodOption,
} from './hypothesis-test-result'
import { averageRanks, normalizeContinuityCorrection, normalizeMethod } from './internal/ranks'
import { assertSample, clampPValue, normalizeAlternative, zeroVarianceError } from './internal/validation'

export interface MannWhitneyUTestOptions extends HypothesisTestAlternativeOptions {
  /** Defaults to `auto`: `exact` without tied values when the smaller sample has at most 8 values, else `asymptotic`. */
  readonly method?: HypothesisTestMethodOption
  /** Subtract one half from the normal approximation. Defaults to `true`. The exact method ignores it. */
  readonly continuityCorrection?: boolean
}

export interface MannWhitneyUTestResult extends AlternativeHypothesisTestResult {
  /** The U statistic of `first`: the number of pairs where `first` exceeds `second`, counting ties as one half. */
  readonly statistic: number
  /** The U statistic of `second`, which is `first.length * second.length - statistic`. */
  readonly secondStatistic: number
}

const EXACT_SIZE_LIMIT = 8
/** Largest `min(m, n) ** 2 * max(m, n)` the exact distribution is built for. */
const EXACT_WORK_LIMIT = 2e7

function bitLength(value: bigint): number {
  return value.toString(2).length
}

function bigRatio(numerator: bigint, denominator: bigint): number {
  if (numerator === 0n) {
    return 0
  }

  const shift = Math.max(0, bitLength(denominator) - bitLength(numerator) + 64)

  return Number((numerator << BigInt(shift)) / denominator) / 2 ** shift
}

/**
 * Counts of the ways each U value arises, from the Gaussian binomial coefficient
 * `prod_{k=1..m} (1 - q^(n+k)) / (1 - q^k)` with `m <= n`. Exact in BigInt, so no count rounds or overflows.
 */
function nullCounts(m: number, n: number): bigint[] {
  const top = m * n
  const counts = Array<bigint>(top + 1).fill(0n)

  counts[0] = 1n

  for (let k = 1; k <= m; k += 1) {
    const shift = n + k

    for (let u = top; u >= shift; u -= 1) {
      counts[u] -= counts[u - shift]
    }

    for (let u = k; u <= top; u += 1) {
      counts[u] += counts[u - k]
    }
  }

  return counts
}

/** `P(U >= floor(u))` under the null, rounding a fractional tied statistic down as SciPy does. */
function exactSurvival(counts: readonly bigint[], u: number): number {
  let total = 0n

  for (const count of counts) {
    total += count
  }

  let tail = 0n

  for (let k = Math.max(0, Math.floor(u)); k < counts.length; k += 1) {
    tail += counts[k]
  }

  return bigRatio(tail, total)
}

/**
 * Mann-Whitney U rank test of whether two independent samples come from the same distribution, matching
 * `scipy.stats.mannwhitneyu`. `greater` tests that values of `first` tend to exceed values of `second`. The statistic
 * is the U of `first`.
 *
 * `auto` uses the exact null distribution when there are no tied values and the smaller sample has at most 8 values,
 * which is SciPy's rule, provided the distribution costs at most 2e7 steps to build; otherwise it uses the normal
 * approximation with tie correction. `exact` with tied values truncates the statistic as SciPy does. Building the exact
 * distribution takes `O(m² n)` time and `O(m n)` space for sizes `m <= n`.
 *
 * When every value is equal the variance is zero. SciPy returns NaN there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `NON_FINITE_SAMPLE`, `INVALID_OPTION` (also for an
 * `exact` method beyond the work limit), or `ZERO_VARIANCE`.
 */
export function mannWhitneyUTest(
  first: ArrayLike<number>,
  second: ArrayLike<number>,
  options?: MannWhitneyUTestOptions,
): MannWhitneyUTestResult {
  assertSample(first, 'first', 1)
  assertSample(second, 'second', 1)
  const alternative = normalizeAlternative(options?.alternative)
  const requested = normalizeMethod(options?.method)
  const continuity = normalizeContinuityCorrection(options?.continuityCorrection, true)
  const n1 = first.length
  const n2 = second.length
  const pooled = new Float64Array(n1 + n2)

  for (let i = 0; i < n1; i += 1) {
    pooled[i] = first[i]
  }

  for (let i = 0; i < n2; i += 1) {
    pooled[n1 + i] = second[i]
  }

  const { ranks, tieTerm } = averageRanks(pooled)

  let rankSum = 0

  for (let i = 0; i < n1; i += 1) {
    rankSum += ranks[i]
  }

  const u1 = rankSum - (n1 * (n1 + 1)) / 2
  const u2 = n1 * n2 - u1
  const u = alternative === 'greater' ? u1 : alternative === 'less' ? u2 : Math.max(u1, u2)
  const factor = alternative === 'two-sided' ? 2 : 1
  const small = Math.min(n1, n2)
  const large = Math.max(n1, n2)
  const affordable = small * small * large <= EXACT_WORK_LIMIT
  const method =
    requested === 'auto'
      ? tieTerm === 0 && small <= EXACT_SIZE_LIMIT && affordable
        ? 'exact'
        : 'asymptotic'
      : requested

  let probability: number

  if (method === 'exact') {
    if (!affordable) {
      throw new HypothesisTestInvalidInputError(
        'INVALID_OPTION',
        `the exact method supports min(n1, n2)² · max(n1, n2) up to ${EXACT_WORK_LIMIT}, received ${n1} and ${n2} values`,
      )
    }

    probability = exactSurvival(nullCounts(small, large), u)
  } else {
    const total = n1 + n2
    const variance = ((n1 * n2) / 12) * (total + 1 - tieTerm / (total * (total - 1)))

    if (!(variance > 0)) {
      throw zeroVarianceError('mannWhitneyUTest')
    }

    const z = (u - (n1 * n2) / 2 - (continuity ? 0.5 : 0)) / Math.sqrt(variance)

    probability = normalDistribution({ mean: 0, standardDeviation: 1 }).survivalProbability(z)
  }

  return {
    statistic: u1,
    secondStatistic: u2,
    pValue: clampPValue(factor * probability),
    method,
    alternative,
  }
}
