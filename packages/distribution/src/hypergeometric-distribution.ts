import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { discreteMembers, pointMassDraw, rawDiscreteMoment } from './internal/discrete-members'
import {
  type HypergeometricMassRatio,
  hypergeometricInversionDraw,
  hypergeometricMassRatio,
  hypergeometricMode,
  hypergeometricRejectionDraw,
} from './internal/samplers/hypergeometric'
import { inverseNormal } from './internal/special/inverse-normal'
import { logHypergeometricMass } from './internal/special/loader'
import { assertParameter } from './internal/validation'

/** The largest supported hypergeometric population size. */
export const HYPERGEOMETRIC_MAX_POPULATION_SIZE = 100_000

export interface HypergeometricDistributionParameters {
  /** Number of items in the population, through `HYPERGEOMETRIC_MAX_POPULATION_SIZE`. */
  readonly populationSize: number
  /** Number of successes in the population, from zero through its size. */
  readonly successCount: number
  /** Number of draws without replacement, from zero through the population size. */
  readonly sampleSize: number
}

/** The count of successes in draws without replacement. */
export interface HypergeometricDistribution
  extends DiscreteDistribution<'hypergeometric', HypergeometricDistributionParameters>, DistributionMoments {}

/**
 * Sum one tail relative to its first mass. The ratios diminish in the outward
 * direction, bounding the omitted terms by the remaining geometric series.
 * https://www.stat.ethz.ch/R-manual/R-devel/library/stats/help/dhyper.html
 */
function sumTail(
  first: number,
  end: number,
  direction: -1 | 1,
  ratio: HypergeometricMassRatio,
  logMass: (k: number) => number,
): number {
  let term = 1
  let sum = 1
  let lost = 0
  for (let k = first; k !== end; k += direction) {
    const nextRatio = ratio(k, direction)
    term *= nextRatio
    if (term <= Number.EPSILON * sum * (1 - nextRatio) * 0.5) {
      break
    }
    const corrected = term - lost
    const next = sum + corrected
    lost = next - sum - corrected
    sum = next
  }
  return Math.exp(logMass(first) + Math.log(sum))
}

/**
 * Construct the count law for draws without replacement.
 *
 * Draws consume two 32-bit words for a point mass or when the sample
 * or its complement has fewer than 10 items. The wider case uses ratio-of-
 * uniforms rejection and a variable number of words. The same seed replays
 * on the same engine build and platform. One differing comparison on
 * another engine can change every subsequent draw.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported count.
 */
export function hypergeometricDistribution({
  populationSize,
  successCount,
  sampleSize,
}: HypergeometricDistributionParameters): HypergeometricDistribution {
  assertParameter(
    'populationSize',
    populationSize,
    Number.isSafeInteger(populationSize) && populationSize >= 0 && populationSize <= HYPERGEOMETRIC_MAX_POPULATION_SIZE,
  )
  assertParameter(
    'successCount',
    successCount,
    Number.isSafeInteger(successCount) && successCount >= 0 && successCount <= populationSize,
  )
  assertParameter(
    'sampleSize',
    sampleSize,
    Number.isSafeInteger(sampleSize) && sampleSize >= 0 && sampleSize <= populationSize,
  )

  const lower = Math.max(0, sampleSize - (populationSize - successCount))
  const upper = Math.min(sampleSize, successCount)
  const pointMass = lower === upper ? lower : undefined
  const successFraction = populationSize === 0 ? 0 : successCount / populationSize
  const mean = pointMass ?? sampleSize * successFraction
  const variance =
    pointMass === undefined ? mean * (1 - successFraction) * ((populationSize - sampleSize) / (populationSize - 1)) : 0
  const deviation = Math.sqrt(variance)
  const mode = hypergeometricMode(populationSize, successCount, sampleSize)
  const ratio = hypergeometricMassRatio(populationSize, successCount, sampleSize)
  const logMass = (k: number): number => logHypergeometricMass(k, populationSize, successCount, sampleSize)
  const lowerTail = (k: number): number => sumTail(k, lower, -1, ratio, logMass)
  const upperTail = (k: number): number => sumTail(k + 1, upper, 1, ratio, logMass)
  const members = discreteMembers(
    lower,
    upper,
    logMass,
    (k) => (k < mode ? lowerTail(k) : 1 - upperTail(k)),
    (k) => (k < mode ? 1 - lowerTail(k) : upperTail(k)),
    (p) => pointMass ?? mean + deviation * inverseNormal(p),
  )

  const draw =
    pointMass === undefined
      ? Math.min(sampleSize, populationSize - sampleSize) < 10
        ? hypergeometricInversionDraw(lower, upper, mode, ratio)
        : hypergeometricRejectionDraw(populationSize, successCount, sampleSize)
      : pointMassDraw(pointMass)

  return Object.freeze({
    kind: 'hypergeometric' as const,
    parameters: Object.freeze({ populationSize, successCount, sampleSize }),
    ...members,
    mean,
    variance,
    rawMoment: (order: number) =>
      rawDiscreteMoment(
        order,
        mean,
        pointMass,
        (k) => (sampleSize - k + 1) * ((successCount - k + 1) / (populationSize - k + 1)),
      ),
    draw,
  })
}
