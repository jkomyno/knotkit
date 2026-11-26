import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { DistributionInvalidInputError } from './errors'
import { compensatedSum } from './internal/compensated-sum'
import { exactWeightedMoment } from './internal/exact-weighted-moment'
import { discreteMembers } from './internal/members/discrete'
import { isProbability, type Probability } from './probability'
import { PROBABILITY_TABLE_SUM_TOLERANCE, isUnitTotal } from './probability-vector'

export interface ProbabilityTableDistributionParameters {
  readonly values: readonly number[]
  readonly probabilities: readonly Probability[]
}

export interface ProbabilityTableDistribution
  extends DiscreteDistribution<'probability-table', ProbabilityTableDistributionParameters>, DistributionMoments {}

function invalidTable(message: string): DistributionInvalidInputError {
  return new DistributionInvalidInputError('INVALID_TABLE', `probabilityTableDistribution: ${message}`)
}

function firstAtLeast(values: ArrayLike<number>, target: number): number {
  let lower = 0
  let upper = values.length

  while (lower < upper) {
    const middle = lower + Math.floor((upper - lower) / 2)

    if (values[middle] < target) {
      lower = middle + 1
    } else {
      upper = middle
    }
  }

  return lower
}

function firstAbove(values: ArrayLike<number>, target: number): number {
  let lower = 0
  let upper = values.length

  while (lower < upper) {
    const middle = lower + Math.floor((upper - lower) / 2)

    if (values[middle] <= target) {
      lower = middle + 1
    } else {
      upper = middle
    }
  }

  return lower
}

function weightedMoment(
  values: readonly number[],
  probabilities: readonly Probability[],
  order: number,
  center: number,
  scale: number,
): number {
  if (!Number.isFinite((2 * scale) ** order)) {
    return exactWeightedMoment(values, probabilities, order, center)
  }

  const add = compensatedSum()

  let result = 0

  for (let i = 0; i < values.length; i += 1) {
    if (probabilities[i] > 0) {
      result = add(probabilities[i] * (values[i] - center) ** order)
    }
  }

  return result
}

/**
 * Build a finite discrete distribution from strictly increasing finite values and the associated masses.
 * The masses are preserved. The cumulative array ends at one for the final positive mass.
 *
 * Construction takes O(n) time and space. Evaluation and quantiles take O(log n) time.
 * Draws consume two 32-bit words.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_TABLE` for invalid rows or total mass.
 */
export function probabilityTableDistribution({
  values: inputValues,
  probabilities: inputProbabilities,
}: ProbabilityTableDistributionParameters): ProbabilityTableDistribution {
  if (
    !Array.isArray(inputValues) ||
    !Array.isArray(inputProbabilities) ||
    inputValues.length === 0 ||
    inputValues.length !== inputProbabilities.length
  ) {
    throw invalidTable('values and probabilities must have the same nonzero length')
  }

  const values = inputValues.slice()
  const probabilities = inputProbabilities.slice()
  const cumulative = new Float64Array(values.length)
  const survival = new Float64Array(values.length)
  const add = compensatedSum()

  let first = -1
  let last = -1
  let total = 0

  for (let i = 0; i < values.length; i += 1) {
    if (!Number.isFinite(values[i]) || (i > 0 && values[i] <= values[i - 1])) {
      throw invalidTable(`values must be finite and strictly increasing, received ${values[i]} at index ${i}`)
    }

    const mass = probabilities[i]

    if (!isProbability(mass)) {
      throw invalidTable(`probabilities must belong to [0, 1], received ${mass} at index ${i}`)
    }

    if (mass > 0) {
      if (first === -1) {
        first = i
      }

      last = i
    }

    total = add(mass)
    cumulative[i] = total
  }

  if (!isUnitTotal(total)) {
    throw invalidTable(
      `probabilities must sum to one within ${PROBABILITY_TABLE_SUM_TOLERANCE}, received a total of ${total}`,
    )
  }

  cumulative.fill(1, last)

  // Keep search ordering when accepted rounding puts a prefix just above one.
  for (let i = last - 1; i >= first && cumulative[i] > 1; i -= 1) {
    cumulative[i] = 1
  }

  const addSurvival = compensatedSum()

  for (let i = values.length - 1; i >= 0; i -= 1) {
    survival[i] = addSurvival(probabilities[i])
  }

  const lowerBound = values[first]
  const upperBound = values[last]
  const scale = Math.max(Math.abs(lowerBound), Math.abs(upperBound))
  const mean = weightedMoment(values, probabilities, 1, 0, scale)

  return discreteMembers({
    kind: 'probability-table',
    parameters: { values, probabilities },
    support: { lowerBound, upperBound },
    mass: {
      linear: (x) => {
        const index = firstAtLeast(values, x)

        return values[index] === x ? probabilities[index] : 0
      },
    },
    lowerTail: (x) => cumulative[firstAbove(values, x) - 1],
    upperTail: (x) => survival[firstAbove(values, x)],
    quantile: { inverse: (p) => values[firstAtLeast(cumulative, p)] },
    moments: {
      mean,
      variance: Number.isFinite(mean) ? weightedMoment(values, probabilities, 2, mean, scale) : Infinity,
      rawMomentFromOrderTwo: (order) => weightedMoment(values, probabilities, order, 0, scale),
    },
  })
}
