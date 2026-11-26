import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousMembers } from './internal/members/continuous'
import { assertFiniteRange } from './internal/parameters'
import { drawGamma } from './internal/samplers/gamma'
import { logGammaRatio, regularizedBetaLower, regularizedBetaUpper } from './internal/special/incomplete-beta'
import { inverseNormal } from './internal/special/inverse-normal'
import { REAL_SUPPORT } from './internal/support'
import { openUnitUniform } from './internal/uniform'

/** The supported range of the degrees of freedom. */
export const STUDENT_T_MIN_DEGREES_OF_FREEDOM = 0.1
export const STUDENT_T_MAX_DEGREES_OF_FREEDOM = 1e5

/** Positive degrees of freedom, which can be fractional. */
export interface StudentTDistributionParameters {
  readonly degreesOfFreedom: number
}

/**
 * A Student's t distribution on the real line.
 * The mean is 0 above one degree of freedom and `NaN` otherwise. The variance is `degreesOfFreedom / (degreesOfFreedom - 2)`
 * above two, `Infinity` up to two and `NaN` at or below one. `rawMoment(order)` is 0 for an odd order below the degrees
 * of freedom, `Infinity` for an even order at or above them and `NaN` for an odd order at or above them.
 */
export interface StudentTDistribution
  extends ContinuousDistribution<'student-t', StudentTDistributionParameters>, DistributionMoments {}

/**
 * Create a Student's t distribution with the given degrees of freedom. One degree of freedom is the Cauchy distribution.
 * Tails use the regularized incomplete beta function. Each draw divides a normal draw by the square root of a scaled
 * chi-squared draw and consumes a variable number of 32-bit words.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for unsupported degrees of freedom.
 */
export function studentTDistribution(parameters: StudentTDistributionParameters): StudentTDistribution {
  const { degreesOfFreedom } = parameters

  assertFiniteRange(
    'studentTDistribution',
    'degreesOfFreedom',
    degreesOfFreedom,
    STUDENT_T_MIN_DEGREES_OF_FREEDOM,
    STUDENT_T_MAX_DEGREES_OF_FREEDOM,
  )
  const v = degreesOfFreedom
  const half = v / 2
  const root = Math.sqrt(v)
  const logNormalizer = -logGammaRatio(half, 0.5) - 0.5 * Math.log(v * Math.PI)
  // The probability above a nonnegative magnitude, from whichever beta argument keeps its own small side exact.
  const tailBeyond = (magnitude: number): number => {
    const squared = magnitude * magnitude

    return squared > v
      ? 0.5 * regularizedBetaLower(half, 0.5, v / (v + squared))
      : 0.5 * regularizedBetaUpper(0.5, half, squared / (v + squared))
  }
  const mean = v > 1 ? 0 : NaN
  const variance = v > 2 ? v / (v - 2) : v > 1 ? Infinity : NaN

  return continuousMembers({
    kind: 'student-t',
    parameters: { degreesOfFreedom: v },
    support: REAL_SUPPORT,
    logDensity: (x) => {
      const ratio = x / root

      return logNormalizer - (half + 0.5) * Math.log1p(ratio * ratio)
    },
    lowerTail: (x) => (x < 0 ? tailBeyond(-x) : 1 - tailBeyond(x)),
    upperTail: (x) => (x < 0 ? 1 - tailBeyond(-x) : tailBeyond(x)),
    quantile: {
      search: {
        estimate: (p) => {
          if (v >= 3) {
            const z = inverseNormal(p)

            return z + (z * z * z + z) / (4 * v)
          }

          return p < 0.5 ? -1 / Math.tan(Math.PI * p) : 1 / Math.tan(Math.PI * (1 - p))
        },
        logDensityDerivative: (x) => (-(v + 1) * x) / (v + x * x),
      },
    },
    draw: (random) => {
      const normal = inverseNormal(openUnitUniform(random))
      const chiSquared = drawGamma(half, 0.5, random)

      return Math.max(-Number.MAX_VALUE, Math.min(Number.MAX_VALUE, normal / Math.sqrt(chiSquared / v)))
    },
    moments: {
      mean,
      variance,
      rawMomentFromOrderTwo: (order) => {
        if (order % 2 === 1) {
          return order < v ? 0 : NaN
        }

        if (order >= v) {
          return Infinity
        }

        let moment = 1

        for (let i = 1; i <= order / 2; i += 1) {
          moment *= (v * (2 * i - 1)) / (v - 2 * i)
        }

        return moment
      },
    },
  })
}
