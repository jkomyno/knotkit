import type { RandomSource } from '@knotkit/prng'
import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { DistributionInvalidInputError } from './errors'
import { compensatedSum } from './internal/compensated-sum'
import { clampProbability } from './internal/probability-clamp'
import { openUnitUniform } from './internal/uniform'
import { assertEvaluationPoint, assertMomentOrder } from './internal/validation'
import type { Probability } from './probability'

/** Maximum absolute deviation of the supplied total mass from one. */
export const PROBABILITY_TABLE_SUM_TOLERANCE = 1e-12

export interface ProbabilityTableDistributionParameters {
  readonly values: readonly number[]
  readonly probabilities: readonly Probability[]
}

export interface ProbabilityTableDistribution
  extends DiscreteDistribution<'probability-table', ProbabilityTableDistributionParameters>, DistributionMoments {}

function invalidTable(message: string): DistributionInvalidInputError {
  return new DistributionInvalidInputError('INVALID_TABLE', message)
}

function firstAtLeast(values: ArrayLike<number>, target: number, strict = false): number {
  let lower = 0
  let upper = values.length
  while (lower < upper) {
    const middle = lower + Math.floor((upper - lower) / 2)
    if (values[middle] < target || (strict && values[middle] === target)) {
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
  const add = compensatedSum()
  let result = 0
  const needsScaling = !Number.isFinite((2 * scale) ** order)
  for (let i = 0; i < values.length; i += 1) {
    if (probabilities[i] === 0) {
      continue
    }
    const offset = values[i] - center
    const base = needsScaling ? (Number.isFinite(offset) ? offset / scale : values[i] / scale - center / scale) : offset
    result = add(probabilities[i] * base ** order)
  }
  if (!needsScaling || result === 0) {
    return result
  }
  const poweredScale = scale ** order
  return Number.isFinite(poweredScale)
    ? poweredScale * result
    : Math.sign(result) * Math.exp(order * Math.log(scale) + Math.log(Math.abs(result)))
}

/**
 * Build a finite discrete law from strictly increasing finite values and the associated masses.
 * The masses are preserved. The cumulative array ends at one for the final positive mass.
 *
 * Construction takes O(n) time and space. Evaluation and quantiles take O(log n) time.
 * Draws consume two 32-bit words. The same seed replays on the same engine build and platform.
 * Another engine can produce a different sequence after a single differing calculation.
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

  const values = Object.freeze(inputValues.slice())
  const probabilities = Object.freeze(inputProbabilities.slice())
  const cumulative = new Float64Array(values.length)
  const survival = new Float64Array(values.length)
  const add = compensatedSum()
  let first = -1
  let last = -1
  let total = 0
  for (let i = 0; i < values.length; i += 1) {
    if (!Number.isFinite(values[i]) || (i > 0 && values[i] <= values[i - 1])) {
      throw invalidTable(`values must be finite and strictly increasing, at index ${i}`)
    }
    const mass = probabilities[i]
    if (!Number.isFinite(mass) || mass < 0 || mass > 1) {
      throw invalidTable(`probabilities must belong to [0, 1], at index ${i}`)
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
  if (Math.abs(total - 1) > PROBABILITY_TABLE_SUM_TOLERANCE) {
    throw invalidTable(`probabilities must sum to one within ${PROBABILITY_TABLE_SUM_TOLERANCE}`)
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
  const support = Object.freeze({ lowerBound, upperBound })
  const scale = Math.max(Math.abs(lowerBound), Math.abs(upperBound))
  const mean = weightedMoment(values, probabilities, 1, 0, scale)
  const variance = Number.isFinite(mean) ? weightedMoment(values, probabilities, 2, mean, scale) : Infinity

  const probability = (x: number): Probability => {
    assertEvaluationPoint(x)
    const index = firstAtLeast(values, x)
    return values[index] === x ? probabilities[index] : clampProbability(0)
  }
  const quantile = (p: Probability): number => {
    assertEvaluationPoint(p)
    return p === 0 ? lowerBound : p === 1 ? upperBound : values[firstAtLeast(cumulative, p)]
  }
  return Object.freeze({
    kind: 'probability-table' as const,
    parameters: Object.freeze({ values, probabilities }),
    support,
    probability,
    logProbability: (x: number) => Math.log(probability(x)),
    cumulativeProbability: (x: number) => {
      assertEvaluationPoint(x)
      return clampProbability(cumulative[firstAtLeast(values, x, true) - 1] ?? 0)
    },
    survivalProbability: (x: number) => {
      assertEvaluationPoint(x)
      return clampProbability(x < lowerBound ? 1 : (survival[firstAtLeast(values, x, true)] ?? 0))
    },
    quantile,
    draw: (random: RandomSource) => quantile(openUnitUniform(random)),
    mean,
    variance,
    rawMoment: (order: number) => {
      assertMomentOrder(order)
      return order === 0 ? 1 : order === 1 ? mean : weightedMoment(values, probabilities, order, 0, scale)
    },
  })
}
