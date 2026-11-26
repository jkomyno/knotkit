import { HALF_LOG_TWO_PI, stirlingCorrection } from './internal/stirling-series'
import { assertBoundedCount, assertCount } from './internal/validation'

const FINITE_FACTORIAL_LIMIT = 170

let exactLogFactorials: Float64Array | undefined

function exactFactorial(n: number): bigint {
  const limit = BigInt(n)

  let product = 1n

  for (let value = 2n; value <= limit; value += 1n) {
    product *= value
  }

  return product
}

function buildExactLogFactorials(): Float64Array {
  const logs = new Float64Array(FINITE_FACTORIAL_LIMIT + 1)

  let product = 1n

  for (let value = 1; value <= FINITE_FACTORIAL_LIMIT; value += 1) {
    product *= BigInt(value)
    logs[value] = Math.log(Number(product))
  }

  return logs
}

/**
 * Count permutations of n items as a bigint, with factorial(0) = 1n.
 *
 * O(n) multiplications.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function factorial(n: number): bigint {
  assertBoundedCount(n)
  return exactFactorial(n)
}

/**
 * Take the natural logarithm of n! for any non-negative safe integer n.
 *
 * O(1) time, using a once-built table of exact log-factorials up to 170 and a Stirling expansion thereafter.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count.
 */
export function logFactorial(n: number): number {
  assertCount(n, 'n')

  if (n <= FINITE_FACTORIAL_LIMIT) {
    exactLogFactorials ??= buildExactLogFactorials()
    return exactLogFactorials[n]
  }

  return (n + 0.5) * Math.log(n) - n + HALF_LOG_TWO_PI + stirlingCorrection(n)
}
