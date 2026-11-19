import type { RandomSource } from '@knotkit/prng'
import type { DiscreteDistribution } from './distribution'
import { callbackProbability } from './internal/callback-value'
import { compensatedSum } from './internal/compensated-sum'
import { clampProbability, ONE_PROBABILITY, ZERO_PROBABILITY } from './internal/probability-clamp'
import { discreteQuantile } from './internal/quantile-search'
import { openUnitUniform } from './internal/uniform'
import { assertEvaluationPoint, assertParameter } from './internal/validation'
import type { Probability } from './probability'

export interface CustomDiscreteDistributionParameters {
  readonly lowerBound: number
  readonly upperBound: number
  readonly probability: (value: number) => number
  readonly cumulativeProbability?: (value: number) => number
}

export interface CustomDiscreteDistribution extends DiscreteDistribution<
  'custom-discrete',
  CustomDiscreteDistributionParameters
> {
  /** @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT`, `INVALID_CALLBACK_VALUE`, or `QUANTILE_NOT_BRACKETED`. */
  readonly quantile: (p: Probability) => number
}

/**
 * Build a distribution over integer outcomes. Infinite upper support requires the cumulative callback.
 * Finite tails sum the supplied masses on their own side. Infinite survival uses the complement of the CDF.
 *
 * Draws consume two 32-bit words and replay only when the callbacks are deterministic.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for invalid bounds or missing callbacks.
 * Calls to the returned distribution throw `INVALID_CALLBACK_VALUE` when a consumed callback result is outside [0, 1].
 */
export function customDiscreteDistribution(
  parameters: CustomDiscreteDistributionParameters,
): CustomDiscreteDistribution {
  const { lowerBound, upperBound, probability: massAt, cumulativeProbability: cumulativeAt } = parameters
  assertParameter('lowerBound', lowerBound, Number.isSafeInteger(lowerBound))
  assertParameter(
    'upperBound',
    upperBound,
    upperBound === Infinity || (Number.isSafeInteger(upperBound) && upperBound >= lowerBound),
  )
  assertParameter('probability', massAt, typeof massAt === 'function')
  assertParameter(
    'cumulativeProbability',
    cumulativeAt,
    typeof cumulativeAt === 'function' || (cumulativeAt === undefined && upperBound !== Infinity),
  )

  const mass = (x: number): number => callbackProbability('probability', massAt(x))
  const rangeMass = (from: number, to: number): number => {
    const add = compensatedSum()
    let total = 0
    for (let k = from; k <= to; k += 1) {
      total = add(mass(k))
    }
    return total
  }
  const cumulativeProbability = (x: number): Probability => {
    assertEvaluationPoint(x)
    if (x < lowerBound) {
      return ZERO_PROBABILITY
    }
    if (x >= upperBound) {
      return ONE_PROBABILITY
    }
    const k = Math.floor(x)
    return clampProbability(
      cumulativeAt === undefined
        ? rangeMass(lowerBound, k)
        : callbackProbability('cumulativeProbability', cumulativeAt(k)),
    )
  }
  const probability = (x: number): Probability => {
    assertEvaluationPoint(x)
    return clampProbability(Number.isSafeInteger(x) && x >= lowerBound && x <= upperBound ? mass(x) : 0)
  }
  const quantile = (p: Probability): number => discreteQuantile(p, lowerBound, upperBound, cumulativeProbability)

  return Object.freeze({
    kind: 'custom-discrete' as const,
    parameters: Object.freeze({ ...parameters }),
    support: Object.freeze({ lowerBound, upperBound }),
    probability,
    logProbability: (x: number) => Math.log(probability(x)),
    cumulativeProbability,
    survivalProbability: (x: number) => {
      assertEvaluationPoint(x)
      if (x < lowerBound) {
        return ONE_PROBABILITY
      }
      if (x >= upperBound) {
        return ZERO_PROBABILITY
      }
      return clampProbability(
        upperBound === Infinity ? 1 - cumulativeProbability(x) : rangeMass(Math.floor(x) + 1, upperBound),
      )
    },
    quantile,
    draw: (random: RandomSource) => quantile(openUnitUniform(random)),
  })
}
