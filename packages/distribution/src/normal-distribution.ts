import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousEvaluation, REAL_SUPPORT } from './internal/continuous-evaluation'
import { standardNormalLogDensity } from './internal/normal-density'
import { standardNormalLower, standardNormalUpper } from './internal/special/error-function'
import { inverseNormal } from './internal/special/inverse-normal'
import { openUnitUniform } from './internal/uniform'
import { assertEvaluationPoint, assertMomentOrder, assertParameter } from './internal/validation'

/** The maximum absolute normal mean. */
export const NORMAL_MAX_ABSOLUTE_MEAN = 1e6

/** The maximum normal standard deviation. */
export const NORMAL_MAX_STANDARD_DEVIATION = 1e6

/** Location and positive scale of a normal law. */
export interface NormalDistributionParameters {
  readonly mean: number
  readonly standardDeviation: number
}

/** A normal law on the real line. */
export interface NormalDistribution
  extends ContinuousDistribution<'normal', NormalDistributionParameters>, DistributionMoments {}

/**
 * Create a normal law with finite location and positive scale within the exported bounds.
 * Each draw uses two 32-bit words and replays with the same seed on the same engine build and platform.
 * Draw sequences on a different engine can diverge after a single differing calculation.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported mean or standard deviation.
 */
export function normalDistribution(parameters: NormalDistributionParameters): NormalDistribution {
  const { mean, standardDeviation } = parameters
  assertParameter('mean', mean, Number.isFinite(mean) && Math.abs(mean) <= NORMAL_MAX_ABSOLUTE_MEAN)
  assertParameter(
    'standardDeviation',
    standardDeviation,
    Number.isFinite(standardDeviation) && standardDeviation > 0 && standardDeviation <= NORMAL_MAX_STANDARD_DEVIATION,
  )
  const variance = standardDeviation * standardDeviation
  const logDeviation = Math.log(standardDeviation)
  const standardized = (x: number): number => (x - mean) / standardDeviation
  const inverse = (p: number): number => mean + standardDeviation * inverseNormal(p)

  return {
    kind: 'normal',
    parameters: Object.freeze({ mean, standardDeviation }),
    support: REAL_SUPPORT,
    mean,
    variance,
    ...continuousEvaluation(
      REAL_SUPPORT,
      (x) => standardNormalLogDensity(standardized(x)) - logDeviation,
      (x) => standardNormalLower(standardized(x)),
      (x) => standardNormalUpper(standardized(x)),
    ),
    rawMoment: (order) => {
      assertMomentOrder(order)
      if (order === 0) {
        return 1
      }
      if (order === 1) {
        return mean
      }
      const oddOrder = order % 2 === 1
      if (oddOrder && mean === 0) {
        return 0
      }
      // Keep the recurrence dimensionless and factor the mean out of every
      // odd moment. An even intermediate can overflow even when a tiny mean
      // keeps the requested odd moment representable.
      const scale = Math.max(Math.abs(mean), standardDeviation)
      const squaredLocation = (mean / scale) ** 2
      const scaledVariance = (standardDeviation / scale) ** 2
      let even = 1
      let odd = 1
      for (let i = 2; i <= order; i += 1) {
        if (i % 2 === 0) {
          even = squaredLocation * odd + (i - 1) * scaledVariance * even
        } else {
          odd = even + (i - 1) * scaledVariance * odd
        }
      }
      const factor = oddOrder ? Math.abs(mean) * odd : even
      const power = oddOrder ? order - 1 : order
      const scalePower = scale ** power
      const magnitude =
        scalePower >= 2 ** -1022 && Number.isFinite(scalePower)
          ? factor * scalePower
          : Math.exp(Math.log(factor) + power * Math.log(scale))
      return oddOrder && mean < 0 ? -magnitude : magnitude
    },
    quantile: (p) => {
      assertEvaluationPoint(p)
      return inverse(p)
    },
    draw: (random) => inverse(openUnitUniform(random)),
  }
}
