import { assertTuple } from './internal/validation'

/**
 * Advance a mixed-radix tuple to the next one in lexicographic order, in place, like an odometer whose last digit
 * turns fastest.
 *
 * `digits[i]` is a choice from 0 to `radices[i] - 1`, so stepping from all zeros visits every element of the
 * Cartesian product of the ranges, `radices[0] × radices[1] × …` tuples in all. Returns `true` after a step. After the
 * last tuple, each digit at its radix minus one, it rewrites every digit to 0 and returns `false`, so a `do…while`
 * loop visits each tuple once.
 *
 * O(m) time per call for m digits, including the check of both arrays, and no allocation. `tupleCursor` checks once
 * and skips the per-call check.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_TUPLE` if the arrays differ in length, a radix is not a
 * positive safe integer, or a digit is not an integer from 0 to its radix minus one.
 */
export function nextTuple(digits: number[], radices: readonly number[]): boolean {
  assertTuple(digits, radices)
  return stepTuple(digits, radices)
}

export function stepTuple(digits: number[], radices: readonly number[]): boolean {
  for (let position = digits.length - 1; position >= 0; position -= 1) {
    if (digits[position] + 1 < radices[position]) {
      digits[position] += 1
      return true
    }

    digits[position] = 0
  }

  return false
}
