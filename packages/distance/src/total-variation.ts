import { checkedProbabilityTotal } from './probability-vector'
import { assertSameDimension, type NumericVector } from './vector'

/**
 * Largest absolute difference in event probability for two probability vectors on the
 * same ordered outcomes. Accepted vectors are normalized by their totals. Returns a
 * distance in [0, 1] in O(n) time and O(1) extra space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION` or `INVALID_PROBABILITIES`.
 */
export function totalVariationDistance(first: NumericVector, second: NumericVector): number {
  assertSameDimension(first, second)
  const firstTotal = checkedProbabilityTotal(first)
  const secondTotal = checkedProbabilityTotal(second)

  let difference = 0
  let lost = 0

  for (let index = 0; index < first.length; index += 1) {
    const gap = Math.abs(first[index] / firstTotal - second[index] / secondTotal)
    const corrected = gap - lost
    const next = difference + corrected

    lost = next - difference - corrected
    difference = next
  }

  // Rounded normalized masses can sum to slightly more than one.
  return Math.min(1, difference / 2)
}
