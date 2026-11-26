import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { MIN_NORMAL } from './internal/binary64'
import { continuousMembers } from './internal/members/continuous'
import { standardNormalLogDensity } from './internal/normal-density'
import { assertFiniteRange, assertParameter } from './internal/parameters'
import { standardNormalLower, standardNormalUpper } from './internal/special/error-function'
import { inverseNormal } from './internal/special/inverse-normal'
import { REAL_SUPPORT } from './internal/support'

/** The maximum absolute normal mean. */
export const NORMAL_MAX_ABSOLUTE_MEAN = 1e6

/** The maximum normal standard deviation. */
export const NORMAL_MAX_STANDARD_DEVIATION = 1e6

/** Location and positive scale of a normal distribution. */
export interface NormalDistributionParameters {
  readonly mean: number
  readonly standardDeviation: number
}

/** A normal distribution on the real line. */
export interface NormalDistribution
  extends ContinuousDistribution<'normal', NormalDistributionParameters>, DistributionMoments {}

/**
 * Create a normal distribution with finite location and positive scale within the exported bounds.
 * Each draw uses two 32-bit words.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported mean or standard deviation.
 */
export function normalDistribution(parameters: NormalDistributionParameters): NormalDistribution {
  const { mean, standardDeviation } = parameters

  assertFiniteRange('normalDistribution', 'mean', mean, -NORMAL_MAX_ABSOLUTE_MEAN, NORMAL_MAX_ABSOLUTE_MEAN)
  assertParameter(
    'normalDistribution',
    'standardDeviation',
    standardDeviation,
    Number.isFinite(standardDeviation) && standardDeviation > 0 && standardDeviation <= NORMAL_MAX_STANDARD_DEVIATION,
    `a finite number in (0, ${NORMAL_MAX_STANDARD_DEVIATION}]`,
  )
  const variance = standardDeviation * standardDeviation
  const logDeviation = Math.log(standardDeviation)
  const standardized = (x: number): number => (x - mean) / standardDeviation

  return continuousMembers({
    kind: 'normal',
    parameters: { mean, standardDeviation },
    support: REAL_SUPPORT,
    logDensity: (x) => standardNormalLogDensity(standardized(x)) - logDeviation,
    lowerTail: (x) => standardNormalLower(standardized(x)),
    upperTail: (x) => standardNormalUpper(standardized(x)),
    quantile: { inverse: (p) => mean + standardDeviation * inverseNormal(p) },
    moments: {
      mean,
      variance,
      rawMomentFromOrderTwo: (order) => {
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
          scalePower >= MIN_NORMAL && Number.isFinite(scalePower)
            ? factor * scalePower
            : Math.exp(Math.log(factor) + power * Math.log(scale))

        return oddOrder && mean < 0 ? -magnitude : magnitude
      },
    },
  })
}
