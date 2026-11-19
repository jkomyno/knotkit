import type { RandomSource } from '@knotkit/prng'
import type { ContinuousDistribution } from './distribution'
import { callbackProbability, callbackValue } from './internal/callback-value'
import { continuousEvaluation } from './internal/continuous-evaluation'
import { continuousQuantile } from './internal/quantile-search'
import { openUnitUniform } from './internal/uniform'
import { assertEvaluationPoint, assertParameter } from './internal/validation'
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
  /** @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT`, `INVALID_CALLBACK_VALUE`, or `QUANTILE_NOT_BRACKETED`. */
  readonly quantile: (p: Probability) => number
}

/**
 * Build a law with a monotone CDF and a nonnegative density. Omitted survival and quantile functions are derived
 * from the CDF. The quantile of a non-monotone CDF is unspecified.
 *
 * Draws consume two 32-bit words. The same seed replays on the same engine build and platform for deterministic
 * callbacks. A difference in one callback result or comparison on another engine can change subsequent draws.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for a disordered support or invalid callback.
 * Calls to the returned law throw `INVALID_CALLBACK_VALUE` when a consumed callback result is outside its range.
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
  assertParameter('lowerBound', lowerBound, typeof lowerBound === 'number' && lowerBound < Infinity)
  assertParameter('upperBound', upperBound, typeof upperBound === 'number' && upperBound > lowerBound)
  assertParameter('cumulativeProbability', cumulativeAt, typeof cumulativeAt === 'function')
  assertParameter('density', densityAt, typeof densityAt === 'function')
  assertParameter('survivalProbability', survivalAt, survivalAt === undefined || typeof survivalAt === 'function')
  assertParameter('quantile', quantileAt, quantileAt === undefined || typeof quantileAt === 'function')
  const support = Object.freeze({ lowerBound, upperBound })
  const density = (x: number): number => {
    const value = densityAt(x)
    return callbackValue('density', value, typeof value === 'number' && value >= 0)
  }
  const lowerTail = (x: number): number => callbackProbability('cumulativeProbability', cumulativeAt(x))
  const evaluation = continuousEvaluation(
    support,
    (x) => Math.log(density(x)),
    lowerTail,
    (x) => (survivalAt === undefined ? 1 - lowerTail(x) : callbackProbability('survivalProbability', survivalAt(x))),
    density,
  )

  const quantile = (p: Probability): number => {
    if (quantileAt === undefined) {
      return continuousQuantile(
        p,
        lowerBound,
        upperBound,
        evaluation.cumulativeProbability,
        evaluation.density,
        undefined,
        survivalAt === undefined ? undefined : evaluation.survivalProbability,
      )
    }
    assertEvaluationPoint(p)
    if (p === 0 || p === 1) {
      return p === 0 ? lowerBound : upperBound
    }
    const x = quantileAt(p)
    return callbackValue('quantile', x, Number.isFinite(x) && x >= lowerBound && x <= upperBound)
  }

  return Object.freeze({
    kind: 'custom-continuous' as const,
    parameters: Object.freeze({ ...parameters }),
    support,
    ...evaluation,
    quantile,
    draw: (random: RandomSource) => quantile(openUnitUniform(random)),
  })
}
