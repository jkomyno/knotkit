import { assertPermutation } from './internal/validation'

function reverse(values: number[], start: number): void {
  for (let left = start, right = values.length - 1; left < right; left += 1, right -= 1) {
    const value = values[left]

    values[left] = values[right]
    values[right] = value
  }
}

/**
 * Rearrange `values` into the next permutation in lexicographic order, in place.
 *
 * Equal values are interchangeable, so a sequence with repeats visits each distinct arrangement once. Start from the
 * values sorted in ascending order to visit every arrangement. Returns `true` after a step. After the last
 * arrangement, sorted in descending order, it rewrites `values` in ascending order and returns `false`, as C++
 * `std::next_permutation` does. Equal numbers, 0 and -0 among them, count as one value, and the wrap reverses the
 * array, so it can trade their positions. To permute other items, permute numeric ranks that give equal items the same rank:
 * permuting their indices instead treats every item as distinct.
 *
 * O(n) time per call, including the check of `values`, and no allocation. `permutationCursor` checks once and skips
 * the per-call check.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_PERMUTATION` if a value is NaN or not a number.
 */
export function nextPermutation(values: number[]): boolean {
  assertPermutation(values, 'nextPermutation')
  return stepPermutation(values)
}

export function stepPermutation(values: number[]): boolean {
  let pivot = values.length - 2

  while (pivot >= 0 && values[pivot] >= values[pivot + 1]) {
    pivot -= 1
  }

  if (pivot < 0) {
    reverse(values, 0)
    return false
  }

  let swap = values.length - 1

  while (values[swap] <= values[pivot]) {
    swap -= 1
  }

  const value = values[pivot]

  values[pivot] = values[swap]
  values[swap] = value
  reverse(values, pivot + 1)
  return true
}
