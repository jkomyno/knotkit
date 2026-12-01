import { CombinatoricsInvalidInputError } from './errors'
import { assertArrayLength, assertCount } from './internal/validation'
import { stepCombination } from './next-combination'

/** Every combination of k from n items in lexicographic order, one at a time, in one array. */
export interface CombinationCursor {
  /**
   * The current combination: k strictly increasing item indices, a live array the cursor owns. `step` rewrites it in place, so copy it, `[...cursor.current]`, to
   * keep one. Never write to it, even through a cast: the cursor checked its contents once and trusts them afterward.
   */
  readonly current: readonly number[]
  /**
   * Move `current` to the next combination and return `true`. After the last combination, `[n - k, …, n - 1]`,
   * rewrite it to the first, `[0, 1, …, k - 1]`, and return `false`.
   *
   * O(k) time in the worst case, with no argument check and no allocation.
   */
  readonly step: () => boolean
}

/**
 * Start a cursor at the first combination of k from n items, `[0, 1, …, k - 1]`.
 *
 * The cursor owns its array, so the arguments are checked once here and `step` never checks them again. Use it in
 * place of `nextCombination` when a loop takes many steps. O(k) time and one k-element array.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` if n or k is not a non-negative safe integer,
 * `INVALID_COMBINATION` if k > n, or `COUNT_TOO_LARGE` if k exceeds 2^32 - 1, the longest array JavaScript can hold.
 */
export function combinationCursor(n: number, k: number): CombinationCursor {
  assertCount(n, 'n')
  assertCount(k, 'k')

  if (k > n) {
    throw new CombinatoricsInvalidInputError(
      'INVALID_COMBINATION',
      `combinationCursor: k must be at most n = ${n}, received ${k}`,
    )
  }

  assertArrayLength(k, 'combinationCursor')

  const current = Array.from({ length: k }, (_, index) => index)

  return { current, step: () => stepCombination(current, n) }
}
