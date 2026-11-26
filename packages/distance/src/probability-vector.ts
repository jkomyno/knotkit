import { isProbabilityVector } from 'knotkit/distribution'
import { DistanceInvalidInputError } from './errors'
import type { NumericVector } from './vector'

export function checkedProbabilityTotal(values: NumericVector): number {
  if (!isProbabilityVector(values)) {
    throw new DistanceInvalidInputError(
      'INVALID_PROBABILITIES',
      'Each entry must be a probability and each vector must have unit total mass.',
    )
  }

  let sum = 0
  let lost = 0

  for (let index = 0; index < values.length; index += 1) {
    const corrected = values[index] - lost
    const next = sum + corrected

    lost = next - sum - corrected
    sum = next
  }

  return sum
}
