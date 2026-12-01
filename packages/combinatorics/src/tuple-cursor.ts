import { assertRadices, ownedCopy } from './internal/validation'
import { stepTuple } from './next-tuple'

/** Every mixed-radix tuple in lexicographic order, one at a time, in one array. */
export interface TupleCursor {
  /**
   * The current tuple: `current[i]` is a choice from 0 to `radices[i] - 1`, a live array the cursor owns. `step` rewrites it in place, so copy it, `[...cursor.current]`, to
   * keep one. Never write to it, even through a cast: the cursor checked its contents once and trusts them afterward.
   */
  readonly current: readonly number[]
  /**
   * Move `current` to the next tuple, the last digit turning fastest, and return `true`. After the last tuple,
   * rewrite every digit to 0 and return `false`.
   *
   * O(m) time in the worst case for m digits, with no argument check and no allocation.
   */
  readonly step: () => boolean
}

/**
 * Start a cursor at the first tuple over `radices`, all digits 0, so stepping visits the whole Cartesian product of
 * the option lists. The cursor copies `radices`, so a later change to the caller's array does not reach it.
 *
 * The cursor owns its arrays, so the radices are checked once here and `step` never checks them again. Use it in
 * place of `nextTuple` when a loop takes many steps. O(m) time and two m-element arrays.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_TUPLE` if a radix is not a positive safe integer.
 */
export function tupleCursor(radices: readonly number[]): TupleCursor {
  const bounds = ownedCopy(radices)

  assertRadices(bounds, 'tupleCursor')
  const current = bounds.map(() => 0)

  return { current, step: () => stepTuple(current, bounds) }
}
