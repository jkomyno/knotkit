import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { discreteMembers, pointMassDraw, rawDiscreteMoment } from './internal/discrete-members'
import { poissonInversionDraw, poissonRejectionDraw } from './internal/samplers/poisson'
import { regularizedGammaLower, regularizedGammaUpper } from './internal/special/incomplete-gamma'
import { inverseNormal } from './internal/special/inverse-normal'
import { logPoissonMass } from './internal/special/loader'
import { assertParameter } from './internal/validation'

/** The largest supported Poisson mean. */
export const POISSON_MAX_MEAN = 100_000

export interface PoissonDistributionParameters {
  /** Expected count, from zero through `POISSON_MAX_MEAN`. */
  readonly mean: number
}

/** A Poisson count distribution. */
export interface PoissonDistribution
  extends DiscreteDistribution<'poisson', PoissonDistributionParameters>, DistributionMoments {}

/**
 * Construct a Poisson count law. Mean zero gives a point mass at zero.
 *
 * Draws consume two 32-bit words for mean below 10, including zero,
 * and a variable number for transformed rejection at or above mean 10.
 * The same seed replays on the same engine build and platform. One differing
 * comparison on another engine can change every subsequent draw.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported mean.
 */
export function poissonDistribution({ mean }: PoissonDistributionParameters): PoissonDistribution {
  assertParameter('mean', mean, Number.isFinite(mean) && mean >= 0 && mean <= POISSON_MAX_MEAN)
  const deviation = Math.sqrt(mean)
  const pointMass = mean === 0 ? 0 : undefined
  const members = discreteMembers(
    0,
    pointMass ?? Infinity,
    (k) => logPoissonMass(k, mean),
    (k) => regularizedGammaUpper(k + 1, mean),
    (k) => regularizedGammaLower(k + 1, mean),
    (p) => pointMass ?? mean + deviation * inverseNormal(p),
  )
  const draw =
    pointMass === undefined
      ? mean < 10
        ? poissonInversionDraw(mean, members.quantile)
        : poissonRejectionDraw(mean)
      : pointMassDraw(pointMass)
  return Object.freeze({
    kind: 'poisson' as const,
    parameters: Object.freeze({ mean }),
    ...members,
    mean,
    variance: mean,
    rawMoment: (order: number) => rawDiscreteMoment(order, mean, pointMass, () => mean),
    draw,
  })
}
