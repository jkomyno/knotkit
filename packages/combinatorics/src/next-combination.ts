import { assertCombination } from './internal/validation'

/**
 * Advance a combination of k from n items to the next one in lexicographic order, in place.
 *
 * `indices` holds k strictly increasing item indices from 0 to n - 1, and k is its length. Start from
 * `[0, 1, …, k - 1]` to visit every combination. Returns `true` after a step. After the last combination,
 * `[n - k, …, n - 1]`, it rewrites `indices` to the first one and returns `false`, so a `do…while` loop visits each
 * combination once.
 *
 * O(k) time per call, including the check of `indices`, and no allocation. `combinationCursor` checks once and
 * skips the per-call check.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` if n is not a non-negative safe integer, or
 * `INVALID_COMBINATION` if `indices` is longer than n or is not strictly increasing integers from 0 to n - 1.
 */
export function nextCombination(indices: number[], n: number): boolean {
  assertCombination(indices, n)
  return stepCombination(indices, n)
}

export function stepCombination(indices: number[], n: number): boolean {
  const k = indices.length

  let position = k - 1

  while (position >= 0 && indices[position] === n - k + position) {
    position -= 1
  }

  if (position < 0) {
    for (let index = 0; index < k; index += 1) {
      indices[index] = index
    }

    return false
  }

  indices[position] += 1

  for (let next = position + 1; next < k; next += 1) {
    indices[next] = indices[next - 1] + 1
  }

  return true
}
