import { normalDistribution } from 'knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type {
  AlternativeHypothesisTestResult,
  HypothesisTestAlternativeOptions,
  HypothesisTestMethodOption,
} from './hypothesis-test-result'
import { kahanSum } from './internal/kahan-sum'
import { averageRanks, normalizeContinuityCorrection, normalizeMethod } from './internal/ranks'
import { assertSample, clampPValue, normalizeAlternative } from './internal/validation'

export interface WilcoxonSignedRankTestOptions extends HypothesisTestAlternativeOptions {
  /**
   * Defaults to `auto`: `exact` without zero or tied differences up to 50 differences, else `asymptotic`. SciPy's
   * `auto` runs a permutation test for tied or zero differences up to 13 values; this function uses `asymptotic`.
   */
  readonly method?: HypothesisTestMethodOption
  /** Move the normal approximation half a rank toward the mean. Defaults to `false`, as in SciPy. */
  readonly continuityCorrection?: boolean
}

export interface WilcoxonSignedRankTestResult extends AlternativeHypothesisTestResult {
  /** The smaller of the positive and negative rank sums for `two-sided`, else the positive rank sum. */
  readonly statistic: number
  /** The number of nonzero differences ranked. */
  readonly nonzeroCount: number
}

const AUTO_EXACT_LIMIT = 50
const EXACT_LIMIT = 500

/** Probability of each rank sum when each of the ranks `1..n` is independently positive with probability one half. */
function nullProbabilities(n: number): Float64Array {
  const top = (n * (n + 1)) / 2
  const probabilities = new Float64Array(top + 1)

  probabilities[0] = 1

  for (let rank = 1; rank <= n; rank += 1) {
    for (let sum = top; sum >= 0; sum -= 1) {
      probabilities[sum] = 0.5 * (probabilities[sum] + (sum >= rank ? probabilities[sum - rank] : 0))
    }
  }

  return probabilities
}

function sumRange(probabilities: Float64Array, from: number, to: number): number {
  const mass = kahanSum()

  for (let sum = Math.max(0, from); sum <= Math.min(probabilities.length - 1, to); sum += 1) {
    mass.add(probabilities[sum])
  }

  return mass.total()
}

/**
 * Wilcoxon signed-rank test of whether the distribution of `differences` is symmetric about zero, matching
 * `scipy.stats.wilcoxon` with `zero_method='wilcox'`. For paired samples pass `first[i] - second[i]`; for one sample
 * pass `value - median`. `greater` tests that differences tend to be positive. Zero differences are dropped, and
 * tied absolute values take average ranks.
 *
 * The exact null distribution is built in `O(n³)` time for `n` nonzero differences, up to 500. With zeros or ties the
 * exact p-value rounds the statistic conservatively, as SciPy does. The normal approximation applies the tie
 * correction.
 *
 * When every difference is zero nothing is ranked. SciPy returns NaN there; this function throws.
 *
 * @throws {HypothesisTestInvalidInputError} With `EMPTY_SAMPLE`, `NON_FINITE_SAMPLE`, `INVALID_OPTION` (also for an
 * `exact` method above 500 nonzero differences), or `ZERO_VARIANCE` when every difference is zero.
 */
export function wilcoxonSignedRankTest(
  differences: ArrayLike<number>,
  options?: WilcoxonSignedRankTestOptions,
): WilcoxonSignedRankTestResult {
  assertSample(differences, 'differences', 1)
  const alternative = normalizeAlternative(options?.alternative)
  const requested = normalizeMethod(options?.method)
  const continuity = normalizeContinuityCorrection(options?.continuityCorrection, false)

  let nonzero = 0

  for (let i = 0; i < differences.length; i += 1) {
    if (differences[i] !== 0) {
      nonzero += 1
    }
  }

  if (nonzero === 0) {
    throw new HypothesisTestInvalidInputError('ZERO_VARIANCE', 'wilcoxonSignedRankTest requires a nonzero difference')
  }

  const magnitudes = new Float64Array(nonzero)
  const positive = new Uint8Array(nonzero)

  let cursor = 0

  for (let i = 0; i < differences.length; i += 1) {
    const difference = differences[i]

    if (difference !== 0) {
      magnitudes[cursor] = Math.abs(difference)
      positive[cursor] = difference > 0 ? 1 : 0
      cursor += 1
    }
  }

  const { ranks, tieTerm } = averageRanks(magnitudes)

  let positiveSum = 0

  for (let i = 0; i < nonzero; i += 1) {
    if (positive[i] === 1) {
      positiveSum += ranks[i]
    }
  }

  const total = (nonzero * (nonzero + 1)) / 2
  const negativeSum = total - positiveSum
  const statistic = alternative === 'two-sided' ? Math.min(positiveSum, negativeSum) : positiveSum
  const clean = tieTerm === 0 && nonzero === differences.length
  const method =
    requested === 'auto' ? (clean && differences.length <= AUTO_EXACT_LIMIT ? 'exact' : 'asymptotic') : requested

  let pValue: number

  if (method === 'exact') {
    if (nonzero > EXACT_LIMIT) {
      throw new HypothesisTestInvalidInputError(
        'INVALID_OPTION',
        `the exact method supports at most ${EXACT_LIMIT} nonzero differences, received ${nonzero}`,
      )
    }

    const probabilities = nullProbabilities(nonzero)
    const lower = sumRange(probabilities, 0, Math.ceil(positiveSum))
    const upper = sumRange(probabilities, Math.floor(positiveSum), total)

    pValue = alternative === 'less' ? lower : alternative === 'greater' ? upper : 2 * Math.min(lower, upper)
  } else {
    const mean = (nonzero * (nonzero + 1)) / 4
    const scale = Math.sqrt((nonzero * (nonzero + 1) * (2 * nonzero + 1) - tieTerm / 2) / 24)

    let z = (positiveSum - mean) / scale

    if (continuity) {
      const sign = alternative === 'greater' ? 1 : alternative === 'less' ? -1 : Math.sign(z)

      z -= (sign * 0.5) / scale
    }

    const normal = normalDistribution({ mean: 0, standardDeviation: 1 })

    pValue =
      alternative === 'less'
        ? normal.cumulativeProbability(z)
        : alternative === 'greater'
          ? normal.survivalProbability(z)
          : 2 * normal.survivalProbability(Math.abs(z))
  }

  return { statistic, nonzeroCount: nonzero, pValue: clampPValue(pValue), method, alternative }
}
