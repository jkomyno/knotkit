import type { DiscreteDistribution } from './distribution'
import { callbackProbability } from './internal/callback-value'
import { compensatedSum } from './internal/compensated-sum'
import { discreteMembers } from './internal/members/discrete'
import { assertParameter } from './internal/parameters'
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
  /** @throws {DistributionInvalidInputError} With `INVALID_PROBABILITY`, `INVALID_CALLBACK_VALUE`, or `QUANTILE_NOT_BRACKETED`. */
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

  assertParameter(
    'customDiscreteDistribution',
    'lowerBound',
    lowerBound,
    Number.isSafeInteger(lowerBound),
    'a safe integer',
  )
  assertParameter(
    'customDiscreteDistribution',
    'upperBound',
    upperBound,
    upperBound === Infinity || (Number.isSafeInteger(upperBound) && upperBound >= lowerBound),
    'Infinity or a safe integer at or above lowerBound',
  )
  assertParameter('customDiscreteDistribution', 'probability', massAt, typeof massAt === 'function', 'a function')
  assertParameter(
    'customDiscreteDistribution',
    'cumulativeProbability',
    cumulativeAt,
    typeof cumulativeAt === 'function' || (cumulativeAt === undefined && upperBound !== Infinity),
    'a function, which an infinite upperBound requires',
  )

  const mass = (k: number): number => callbackProbability('custom-discrete', 'probability', k, massAt(k))
  const rangeMass = (from: number, to: number): number => {
    const add = compensatedSum()

    let total = 0

    for (let k = from; k <= to; k += 1) {
      total = add(mass(k))
    }

    return total
  }
  const lowerTail = (x: number): number => {
    const k = Math.floor(x)

    return cumulativeAt === undefined
      ? rangeMass(lowerBound, k)
      : callbackProbability('custom-discrete', 'cumulativeProbability', k, cumulativeAt(k))
  }

  return discreteMembers({
    kind: 'custom-discrete',
    parameters: { ...parameters },
    support: { lowerBound, upperBound },
    mass: { linear: (x) => (Number.isSafeInteger(x) ? mass(x) : 0) },
    lowerTail,
    upperTail: (x) => (upperBound === Infinity ? 1 - lowerTail(x) : rangeMass(Math.floor(x) + 1, upperBound)),
    quantile: { integerSearch: {} },
  })
}
