import { logBigInt } from './internal/logarithm'
import { HALF_LOG_TWO_PI, STIRLING_SERIES_MIN_ARGUMENT, stirlingCorrection } from './internal/stirling-series'
import { assertCount, assertSupportedCount } from './internal/validation'

function exactBinomial(n: number, k: number): bigint {
  const start = BigInt(n - k)
  const limit = BigInt(k)

  let choices = 1n

  for (let index = 1n; index <= limit; index += 1n) {
    choices = (choices * (start + index)) / index
  }

  return choices
}

/**
 * Count the combinations of k from n items as a bigint. Returns 0n for k > n.
 *
 * O(min(k, n - k)) arithmetic operations when k <= n.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function binomialCoefficient(n: number, k: number): bigint {
  assertCount(n, 'n')
  assertCount(k, 'k')
  assertSupportedCount(n)
  return k > n ? 0n : exactBinomial(n, Math.min(k, n - k))
}

/**
 * Take the natural logarithm of the number of combinations of k from n items for any non-negative safe integer counts.
 * Returns -Infinity for k > n.
 *
 * O(1) time. Evaluates the logarithmic ratio without subtracting two large log-factorials.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count.
 */
export function logBinomialCoefficient(n: number, k: number): number {
  assertCount(n, 'n')
  assertCount(k, 'k')

  if (k > n) {
    return Number.NEGATIVE_INFINITY
  }

  const chosen = Math.min(k, n - k)

  if (chosen < STIRLING_SERIES_MIN_ARGUMENT) {
    return logBigInt(exactBinomial(n, chosen))
  }

  const remaining = n - chosen
  const logRemainingFraction = Math.log1p(-chosen / n)
  const entropy = chosen * Math.log(n / chosen) - remaining * logRemainingFraction
  const normalization = HALF_LOG_TWO_PI + (Math.log(chosen) + logRemainingFraction) / 2

  return entropy - normalization + stirlingCorrection(n) - stirlingCorrection(chosen) - stirlingCorrection(remaining)
}
