import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { discreteMembers, pointMassDraw, rawDiscreteMoment } from './internal/discrete-members'
import { binomialDraw } from './internal/samplers/binomial'
import { regularizedBetaLower, regularizedBetaUpper } from './internal/special/incomplete-beta'
import { inverseNormal } from './internal/special/inverse-normal'
import { logBinomialMass } from './internal/special/loader'
import { assertParameter } from './internal/validation'
import type { Probability } from './probability'

/** The largest supported binomial trial count. */
export const BINOMIAL_MAX_TRIALS = 200_000

export interface BinomialDistributionParameters {
  /** Number of independent trials, from zero through `BINOMIAL_MAX_TRIALS`. */
  readonly trials: number
  /** The common success probability of each trial. */
  readonly successProbability: Probability
}

/** The count of successes in independent Bernoulli trials. */
export interface BinomialDistribution
  extends DiscreteDistribution<'binomial', BinomialDistributionParameters>, DistributionMoments {}

/**
 * Construct a binomial count law. Zero trials or a success probability of
 * zero or one give a point mass.
 *
 * Draws consume two 32-bit words for a point mass or when the expected
 * smaller outcome count is below 10, and a variable number otherwise.
 * The same seed replays on the same engine build and platform. One differing
 * comparison on another engine can change every subsequent draw.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for unsupported trials or success probability.
 */
export function binomialDistribution({
  trials,
  successProbability,
}: BinomialDistributionParameters): BinomialDistribution {
  assertParameter('trials', trials, Number.isSafeInteger(trials) && trials >= 0 && trials <= BINOMIAL_MAX_TRIALS)
  assertParameter(
    'successProbability',
    successProbability,
    Number.isFinite(successProbability) && successProbability >= 0 && successProbability <= 1,
  )
  const mean = trials * successProbability
  const variance = mean * (1 - successProbability)
  const pointMass = trials === 0 || successProbability === 0 || successProbability === 1 ? mean : undefined
  const deviation = Math.sqrt(variance)
  const members = discreteMembers(
    pointMass ?? 0,
    pointMass ?? trials,
    (k) => logBinomialMass(k, trials, successProbability),
    (k) => regularizedBetaUpper(k + 1, trials - k, successProbability),
    (k) => regularizedBetaLower(k + 1, trials - k, successProbability),
    (p) => pointMass ?? mean + deviation * inverseNormal(p),
  )
  return Object.freeze({
    kind: 'binomial' as const,
    parameters: Object.freeze({ trials, successProbability }),
    ...members,
    mean,
    variance,
    rawMoment: (order: number) =>
      rawDiscreteMoment(order, mean, pointMass, (k) => (trials - k + 1) * successProbability),
    draw: pointMass === undefined ? binomialDraw(trials, successProbability) : pointMassDraw(pointMass),
  })
}
