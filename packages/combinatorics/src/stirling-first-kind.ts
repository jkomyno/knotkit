import { logBigInt } from './internal/logarithm'
import { stirlingCount, stirlingTriangleRow } from './internal/stirling-row'

function existingCycleChoices(items: number): number {
  return items - 1
}

/**
 * Count permutations of n items with k cycles, the unsigned Stirling number of the first kind, as a bigint.
 * Returns 0n for k > n.
 *
 * O(nk) arithmetic operations and O(k) bigint storage when k <= n.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` for an invalid count
 * or `COUNT_TOO_LARGE` if n exceeds `COMBINATORICS_MAX_COUNT`.
 */
export function stirlingFirstKind(n: number, k: number): bigint {
  return stirlingCount(n, k, existingCycleChoices)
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
  return stirlingTriangleRow(n, existingCycleChoices)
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
