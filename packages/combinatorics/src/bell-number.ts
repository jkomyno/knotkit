import { logBigInt } from './internal/logarithm'
import { assertCount, assertSupportedCount } from './internal/validation'

/**
 * Count all set partitions of n items as a bigint, with bellNumber(0) = 1n.
 *
 * O(n²) additions and O(n) bigint storage.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function bellNumber(n: number): bigint {
  assertCount(n, 'n')
  assertSupportedCount(n)
  if (n === 0) {
    return 1n
  }

  const row = Array<bigint>(n).fill(0n)
  row[0] = 1n
  for (let items = 1; items < n; items += 1) {
    let previous = row[0]
    row[0] = row[items - 1]
    for (let column = 1; column <= items; column += 1) {
      const next = row[column]
      row[column] = row[column - 1] + previous
      previous = next
    }
  }
  return row[n - 1]
}

/**
 * Take the natural logarithm of the number of set partitions of n items.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function logBellNumber(n: number): number {
  return logBigInt(bellNumber(n))
}
