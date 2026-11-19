import { logBigInt } from './internal/logarithm'
import { stirlingCount, stirlingRow } from './internal/stirling-row'
import { assertCount, assertSupportedCount } from './internal/validation'

/** The new item can enter any existing block. */
function secondKindMultiplier(_items: number, groups: number): number {
  return groups
}

/**
 * Count partitions of n items into k non-empty blocks as a bigint. Returns 0n for k > n.
 *
 * O(nk) arithmetic operations and O(k) bigint storage when k <= n.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function stirlingSecondKind(n: number, k: number): bigint {
  return stirlingCount(n, k, secondKindMultiplier)
}

/**
 * Return the Stirling numbers of the second kind for k from 0 to n, in order.
 *
 * O(n²) arithmetic operations and O(n) bigint storage.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function stirlingSecondKindRow(n: number): readonly bigint[] {
  assertCount(n, 'n')
  assertSupportedCount(n)
  return stirlingRow(n, n, secondKindMultiplier)
}

/**
 * Take the natural logarithm of the second-kind count. Returns -Infinity for a zero count.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function logStirlingSecondKind(n: number, k: number): number {
  return logBigInt(stirlingSecondKind(n, k))
}
