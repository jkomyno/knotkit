import { type RandomSource, uniformInt } from 'knotkit/prng'
import { assertPositiveWeightDomain, UINT32_RANGE, validateWeights } from './internal/validation'

/**
 * Sample one index proportionally to its finite non-negative weight.
 *
 * Runs in O(weights.length) time and O(1) auxiliary space. Scaling by the
 * largest weight keeps the cumulative sum finite without changing the
 * distribution. The weights are not mutated.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_WEIGHT` when a weight
 * is negative or non-finite, or `ZERO_TOTAL_WEIGHT` when the array is empty or
 * contains no positive weight.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function weightedChoice(random: RandomSource, weights: readonly number[]): number {
  const summary = validateWeights(weights)

  assertPositiveWeightDomain(weights, summary)

  let normalizedTotal = 0
  let lastPositiveIndex = 0

  for (let index = 0; index < weights.length; index += 1) {
    const weight = weights[index] ?? 0

    if (weight > 0) {
      normalizedTotal += weight / summary.maximumWeight
      lastPositiveIndex = index
    }
  }

  const draw = uniformInt(random, UINT32_RANGE)
  const target = (draw / UINT32_RANGE) * normalizedTotal

  let cumulative = 0

  for (let index = 0; index < weights.length; index += 1) {
    cumulative += (weights[index] ?? 0) / summary.maximumWeight

    if (target < cumulative) {
      return index
    }
  }

  return lastPositiveIndex
}
