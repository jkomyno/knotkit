import type { RandomSource } from '@knotkit/prng'
import { assertWeightedSampleSize, validateWeights } from './internal/validation'
import { retainLargestKeys } from './internal/weighted-key'

/**
 * Sample weighted indices without replacement in ascending source order.
 *
 * Uses Efraimidis-Spirakis keys ranked in log space and a bounded min priority
 * queue, taking O(weights.length log sampleSize) time and O(sampleSize)
 * auxiliary space. Zero-weight entries are ineligible, equal keys prefer the
 * lower source index, and the weights are not mutated. Ranking in log space
 * keeps subnormal weights separable rather than tying them all together.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_WEIGHT` when a weight
 * is negative or non-finite, `INVALID_SAMPLE_SIZE` when `sampleSize` is not a
 * valid array size, or `INSUFFICIENT_POSITIVE_WEIGHT` when too few weights are
 * positive.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function weightedSample(
  random: RandomSource,
  weights: readonly number[],
  sampleSize: number,
): readonly number[] {
  const { positiveCount } = validateWeights(weights)
  assertWeightedSampleSize(sampleSize, weights.length, positiveCount, 'weights')

  return retainLargestKeys(
    random,
    weights.length,
    (index) => {
      const weight = weights[index] ?? 0

      // A zero weight is ineligible, and `Math.log` runs once per eligible entry.
      return weight === 0 ? Number.NEGATIVE_INFINITY : Math.log(weight)
    },
    sampleSize,
  )
}
