import type { RandomSource } from 'knotkit/prng'
import { assertWeightedSampleSize, validateLogWeights } from './internal/validation'
import { retainLargestKeys } from './internal/weighted-key'

/**
 * Sample indices without replacement from log-weights, in ascending source order.
 *
 * Each entry is the natural logarithm of a non-negative weight, so
 * `weightedSampleFromLogWeights(random, weights.map(Math.log), sampleSize)`
 * returns exactly what `weightedSample` returns for the same finite weights and
 * source state. Skipping the round trip through `Math.exp` keeps an entry
 * eligible and separable however small its weight is: a log-weight of `-800` is
 * a valid input even though `Math.exp(-800)` is zero.
 *
 * `-Infinity` marks an ineligible entry, mirroring a zero weight exactly: it is
 * skipped before its draw and can never be returned. Every other eligible entry
 * consumes exactly one draw, in source order, and a `sampleSize` of zero
 * consumes none. Uses Efraimidis-Spirakis keys and a bounded min priority queue,
 * taking O(logWeights.length log sampleSize) time and O(sampleSize) auxiliary
 * space. Equal keys prefer the lower source index, and the log-weights are not
 * mutated.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_LOG_WEIGHT` when a
 * log-weight is `NaN` or `+Infinity`, `INVALID_SAMPLE_SIZE` when `sampleSize` is
 * not a valid array size, or `INSUFFICIENT_POSITIVE_WEIGHT` when too few
 * log-weights are finite.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function weightedSampleFromLogWeights(
  random: RandomSource,
  logWeights: readonly number[],
  sampleSize: number,
): readonly number[] {
  const finiteCount = validateLogWeights(logWeights)

  assertWeightedSampleSize(sampleSize, logWeights.length, finiteCount, 'log-weights')

  return retainLargestKeys(
    random,
    logWeights.length,
    (index) => logWeights[index] ?? Number.NEGATIVE_INFINITY,
    sampleSize,
  )
}
