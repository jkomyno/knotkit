import type { ContinuousDistribution } from './distribution'
import { callbackProbability, callbackValue } from './internal/callback-value'
import { continuousMembers } from './internal/members/continuous'
import { assertParameter } from './internal/parameters'
import type { Probability } from './probability'

export interface CustomContinuousDistributionParameters {
  readonly lowerBound: number
  readonly upperBound: number
  readonly cumulativeProbability: (value: number) => number
  readonly density: (value: number) => number
  readonly survivalProbability?: (value: number) => number
  readonly quantile?: (p: Probability) => number
}

export interface CustomContinuousDistribution extends ContinuousDistribution<
  'custom-continuous',
  CustomContinuousDistributionParameters
> {
  /** @throws {DistributionInvalidInputError} With `INVALID_PROBABILITY`, `INVALID_CALLBACK_VALUE`, or `QUANTILE_NOT_BRACKETED`. */
  readonly quantile: (p: Probability) => number
}

/**
 * Build a distribution with a monotone CDF and a nonnegative density. Omitted survival and quantile functions are
 * derived from the CDF. The quantile of a non-monotone CDF is unspecified.
 *
 * Draws consume two 32-bit words and replay only when the callbacks are deterministic.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for a disordered support or invalid callback.
 * Calls to the returned distribution throw `INVALID_CALLBACK_VALUE` when a consumed callback result is outside its range.
 */
export function customContinuousDistribution(
  parameters: CustomContinuousDistributionParameters,
): CustomContinuousDistribution {
  const {
    lowerBound,
    upperBound,
    cumulativeProbability: cumulativeAt,
    density: densityAt,
    survivalProbability: survivalAt,
    quantile: quantileAt,
  } = parameters

  assertParameter(
    'customContinuousDistribution',
    'lowerBound',
    lowerBound,
    typeof lowerBound === 'number' && lowerBound < Infinity,
    'a number below Infinity',
  )
  assertParameter(
    'customContinuousDistribution',
    'upperBound',
    upperBound,
    typeof upperBound === 'number' && upperBound > lowerBound,
    'a number above lowerBound',
  )
  assertParameter(
    'customContinuousDistribution',
    'cumulativeProbability',
    cumulativeAt,
    typeof cumulativeAt === 'function',
    'a function',
  )
  assertParameter('customContinuousDistribution', 'density', densityAt, typeof densityAt === 'function', 'a function')
  assertParameter(
    'customContinuousDistribution',
    'survivalProbability',
    survivalAt,
    survivalAt === undefined || typeof survivalAt === 'function',
    'a function or undefined',
  )
  assertParameter(
    'customContinuousDistribution',
    'quantile',
    quantileAt,
    quantileAt === undefined || typeof quantileAt === 'function',
    'a function or undefined',
  )

  const density = (x: number): number => {
    const value = densityAt(x)

    return callbackValue(
      'custom-continuous',
      'density',
      x,
      value,
      typeof value === 'number' && value >= 0,
      'a nonnegative number',
    )
  }

  return continuousMembers({
    kind: 'custom-continuous',
    parameters: { ...parameters },
    support: { lowerBound, upperBound },
    logDensity: (x) => Math.log(density(x)),
    density,
    lowerTail: (x) => callbackProbability('custom-continuous', 'cumulativeProbability', x, cumulativeAt(x)),
    upperTail:
      survivalAt === undefined
        ? undefined
        : (x) => callbackProbability('custom-continuous', 'survivalProbability', x, survivalAt(x)),
    quantile:
      quantileAt === undefined
        ? { search: {} }
        : {
            inverse: (p) => {
              const x = quantileAt(p)

              return callbackValue(
                'custom-continuous',
                'quantile',
                p,
                x,
                Number.isFinite(x) && x >= lowerBound && x <= upperBound,
                `a finite number in [${lowerBound}, ${upperBound}]`,
              )
            },
          },
  })
}
