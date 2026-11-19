import { HALF_LOG_TWO_PI, stirlingCorrection } from './internal/stirling-series'
import { assertCount, assertSupportedCount } from './internal/validation'

/** Largest n whose factorial is finite after conversion to a double. */
const FINITE_FACTORIAL_LIMIT = 170

function exactFactorial(n: number): bigint {
  const limit = BigInt(n)
  let product = 1n
  for (let value = 2n; value <= limit; value += 1n) {
    product *= value
  }
  return product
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
  assertCount(n, 'n')
  assertSupportedCount(n)
  return exactFactorial(n)
}

/**
 * Take the natural logarithm of n! for any non-negative safe integer n.
 *
 * O(1) time, using exact factorials up to 170 and a Stirling expansion thereafter.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count.
 */
export function logFactorial(n: number): number {
  assertCount(n, 'n')
  if (n <= FINITE_FACTORIAL_LIMIT) {
    return Math.log(Number(exactFactorial(n)))
  }
  return (n + 0.5) * Math.log(n) - n + HALF_LOG_TWO_PI + stirlingCorrection(n)
}
