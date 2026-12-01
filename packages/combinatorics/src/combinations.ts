import { CombinatoricsInvalidInputError } from './errors'
import { assertCount } from './internal/validation'
import { stepCombination } from './next-combination'

const MAX_ARRAY_LENGTH = 2 ** 32 - 1

function* enumerate(n: number, k: number): Generator<number[], void, undefined> {
  if (k > n) {
    return
  }

  const indices = Array.from({ length: k }, (_, index) => index)

  do {
    yield [...indices]
  } while (stepCombination(indices, n))
}

/**
 * Lazily yield every combination of k from n items in lexicographic order, each as a fresh array of k strictly
 * increasing item indices. Yields nothing when k > n, and one empty array when k = 0.
 *
 * O(k) time and one k-element allocation per combination. The arguments are checked when `combinations` is called,
 * not when iteration starts. Use `nextCombination` to step one array in place when a loop must not allocate.
 *
 * @throws {CombinatoricsInvalidInputError} With `INVALID_COUNT` if n or k is not a non-negative safe integer, or
 * `COUNT_TOO_LARGE` if k ≤ n and k exceeds 2^32 - 1, the longest array JavaScript can hold.
 */
export function combinations(n: number, k: number): IterableIterator<number[], void, undefined> {
  assertCount(n, 'n')
  assertCount(k, 'k')

  if (k <= n && k > MAX_ARRAY_LENGTH) {
    throw new CombinatoricsInvalidInputError(
      'COUNT_TOO_LARGE',
      `combinations: k must not exceed ${MAX_ARRAY_LENGTH}, the longest array, received ${k}`,
    )
  }

  return enumerate(n, k)
}
