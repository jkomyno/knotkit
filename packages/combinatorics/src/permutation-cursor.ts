import { assertPermutation, ownedCopy } from './internal/validation'
import { stepPermutation } from './next-permutation'

/** Every distinct arrangement of some numbers in lexicographic order, one at a time, in one array. */
export interface PermutationCursor {
  /**
   * The current arrangement of the values, a live array the cursor owns. `step` rewrites it in place, so copy it, `[...cursor.current]`, to
   * keep one. Never write to it, even through a cast: the cursor checked its contents once and trusts them afterward.
   */
  readonly current: readonly number[]
  /**
   * Move `current` to the next arrangement and return `true`. After the last arrangement, the values in descending
   * order, rewrite it in ascending order and return `false`.
   *
   * O(n) time in the worst case, with no argument check and no allocation.
   */
  readonly step: () => boolean
}

/**
 * Start a cursor at the first arrangement of `values`, a sorted copy in ascending order, so stepping visits every
 * distinct arrangement once. `values` is not changed.
 *
 * The cursor owns its copy, so the values are checked once here and `step` never checks them again. Use it in place
 * of `nextPermutation` when a loop takes many steps. O(n log n) time to sort and one n-element array.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_PERMUTATION` if a value is NaN or not a number.
 */
export function permutationCursor(values: readonly number[]): PermutationCursor {
  const current = ownedCopy(values)

  assertPermutation(current, 'permutationCursor')
  current.sort((left, right) => left - right)

  return { current, step: () => stepPermutation(current) }
}
