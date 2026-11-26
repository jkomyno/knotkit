import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousMembers } from './internal/members/continuous'
import { assertFiniteRange } from './internal/parameters'
import { drawGamma } from './internal/samplers/gamma'
import { logBetaPrefix, regularizedBetaLower, regularizedBetaUpper } from './internal/special/incomplete-beta'
import { NONNEGATIVE_SUPPORT } from './internal/support'

/** The supported range of each degrees-of-freedom parameter. */
export const F_MIN_DEGREES_OF_FREEDOM = 0.1
export const F_MAX_DEGREES_OF_FREEDOM = 1e5

/** The two positive degrees of freedom of an F distribution, which can be fractional. */
export interface FDistributionParameters {
  readonly numeratorDegreesOfFreedom: number
  readonly denominatorDegreesOfFreedom: number
}

/**
 * An F distribution on the nonnegative real line.
 * The mean is `Infinity` for `denominatorDegreesOfFreedom` up to 2. The variance is `Infinity` above 2 and up to 4,
 * and `NaN` at or below 2. `rawMoment(order)` is `Infinity` once `order` reaches half the denominator degrees.
 */
export interface FDistribution extends ContinuousDistribution<'f', FDistributionParameters>, DistributionMoments {}

/**
 * Create an F distribution, the ratio of two chi-squared variables each divided by its degrees of freedom.
 * Tails use the regularized incomplete beta function. Each draw consumes a variable number of 32-bit words and rounds
 * to the finite positive doubles.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for unsupported degrees of freedom.
 */
export function fDistribution(parameters: FDistributionParameters): FDistribution {
  const { numeratorDegreesOfFreedom: d1, denominatorDegreesOfFreedom: d2 } = parameters

  assertFiniteRange(
    'fDistribution',
    'numeratorDegreesOfFreedom',
    d1,
    F_MIN_DEGREES_OF_FREEDOM,
    F_MAX_DEGREES_OF_FREEDOM,
  )
  assertFiniteRange(
    'fDistribution',
    'denominatorDegreesOfFreedom',
    d2,
    F_MIN_DEGREES_OF_FREEDOM,
    F_MAX_DEGREES_OF_FREEDOM,
  )
  const a = d1 / 2
  const b = d2 / 2
  const zeroDensity = d1 < 2 ? Infinity : d1 === 2 ? 1 : 0
  // The beta argument is d1 x / (d1 x + d2). Past one half its complement d2 / (d1 x + d2) is the exact side.
  const complementIsExact = (x: number): boolean => d1 * x > d2
  const complement = (x: number): number => d2 / (d1 * x + d2)
  const logDensity = (x: number): number => {
    if (x === 0) {
      return Math.log(zeroDensity)
    }

    const prefix = complementIsExact(x)
      ? logBetaPrefix(b, a, complement(x))
      : logBetaPrefix(a, b, (d1 * x) / (d1 * x + d2))

    return prefix - Math.log(x)
  }
  const lowerTail = (x: number): number =>
    complementIsExact(x)
      ? regularizedBetaUpper(b, a, complement(x))
      : regularizedBetaLower(a, b, (d1 * x) / (d1 * x + d2))
  const upperTail = (x: number): number =>
    complementIsExact(x)
      ? regularizedBetaLower(b, a, complement(x))
      : regularizedBetaUpper(a, b, (d1 * x) / (d1 * x + d2))
  const mean = d2 > 2 ? d2 / (d2 - 2) : Infinity
  const variance =
    d2 > 4 ? (2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) * (d2 - 2) * (d2 - 4)) : d2 > 2 ? Infinity : NaN

  return continuousMembers({
    kind: 'f',
    parameters: { numeratorDegreesOfFreedom: d1, denominatorDegreesOfFreedom: d2 },
    support: NONNEGATIVE_SUPPORT,
    logDensity,
    density: (x) => (x === 0 ? zeroDensity : Math.exp(logDensity(x))),
    lowerTail,
    upperTail,
    quantile: {
      search: {
        estimate: () => (d2 > 2 ? mean : 1),
        logDensityDerivative: (x) => (a - 1) / x - ((a + b) * d1) / (d2 + d1 * x),
      },
    },
    draw: (random) => {
      const ratio = drawGamma(a, 1, random) / a / (drawGamma(b, 1, random) / b)

      return Math.max(Number.MIN_VALUE, Math.min(Number.MAX_VALUE, ratio))
    },
    moments: {
      mean,
      variance,
      rawMomentFromOrderTwo: (order) => {
        if (order >= b) {
          return Infinity
        }

        let moment = 1

        for (let i = 0; i < order; i += 1) {
          moment *= ((d2 / d1) * (a + i)) / (b - 1 - i)
        }

        return moment
      },
    },
  })
}
