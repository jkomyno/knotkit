import { type RandomSource, uniformInt } from '@knotkit/prng'

/**
 * Return a uniformly shuffled copy of `values` using Fisher-Yates.
 *
 * Runs in O(values.length) time and uses O(values.length) space for the copy.
 * The input is never mutated.
 *
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function shuffled<T>(random: RandomSource, values: readonly T[]): readonly T[] {
  const result = values.slice()

  for (let index = result.length - 1; index > 0; index -= 1) {
    const otherIndex = uniformInt(random, index + 1)
    const value = result[index]
    result[index] = result[otherIndex]
    result[otherIndex] = value
  }

  return result
}
