import { logBigInt } from './internal/logarithm'
import { stirlingCount, stirlingRow } from './internal/stirling-row'
import { assertCount, assertSupportedCount } from './internal/validation'

/** The new item can enter an existing cycle after any earlier item. */
function firstKindMultiplier(items: number): number {
  return items - 1
}

/**
 * Count permutations of n items with k cycles as a bigint. Returns 0n for k > n.
 *
 * O(nk) arithmetic operations and O(k) bigint storage when k <= n.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function stirlingFirstKind(n: number, k: number): bigint {
  return stirlingCount(n, k, firstKindMultiplier)
}

/**
 * Return the unsigned Stirling numbers of the first kind for k from 0 to n, in order.
 *
 * O(n²) arithmetic operations and O(n) bigint storage.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function stirlingFirstKindRow(n: number): readonly bigint[] {
  assertCount(n, 'n')
  assertSupportedCount(n)
  return stirlingRow(n, n, firstKindMultiplier)
}

/**
 * Take the natural logarithm of the unsigned first-kind count. Returns -Infinity for a zero count.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function logStirlingFirstKind(n: number, k: number): number {
  return logBigInt(stirlingFirstKind(n, k))
}
