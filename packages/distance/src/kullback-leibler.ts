import { isProbabilityVector } from 'knotkit/distribution'
import { DistanceInvalidInputError } from './errors'
import { assertSameDimension, type NumericVector } from './vector'

function probabilityTotal(values: NumericVector): number {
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

function term(p: number, q: number): number {
  if (p === 0) {
    return q
  }

  const difference = p - q
  if (Math.abs(difference) <= q / 2) {
    const relative = difference / q
    if (Math.abs(relative) < 1e-4) {
      // Taylor expansion of (1 + x) log(1 + x) - x avoids subtracting its linear term.
      const polynomial = 1 / 2 + relative * (-1 / 6 + relative * (1 / 12 + relative * (-1 / 20 + relative / 30)))
      return q * (relative ** 2 * polynomial)
    }
    return q * ((1 + relative) * Math.log1p(relative) - relative)
  }
  return p * (Math.log(p) - Math.log(q)) - difference
}

/**
 * Directional relative entropy D(first || second) in nats. The vectors describe the same
 * ordered outcomes. Entries must be probabilities and each total must be within the
 * distribution module's probability-table tolerance of one. Accepted vectors are normalized by their totals.
 * A positive first mass paired with zero second mass returns Infinity. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION` or `INVALID_PROBABILITIES`.
 */
export function kullbackLeiblerDivergence(first: NumericVector, second: NumericVector): number {
  assertSameDimension(first, second)
  const firstTotal = probabilityTotal(first)
  const secondTotal = probabilityTotal(second)
  let divergence = 0
  let lost = 0
  for (let index = 0; index < first.length; index += 1) {
    const p = first[index] / firstTotal
    const q = second[index] / secondTotal
    if (p > 0 && q === 0) {
      return Infinity
    }

    // The linear corrections cancel for normalized masses and give nonnegative terms.
    const corrected = term(p, q) - lost
    const next = divergence + corrected
    lost = next - divergence - corrected
    divergence = next
  }
  return divergence
}
