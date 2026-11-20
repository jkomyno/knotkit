import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { integerLatticeMembers } from './internal/members/integer-lattice'
import { assertIntegerRange, assertParameter } from './internal/parameters'
import { binomialDraw } from './internal/samplers/binomial'
import { regularizedBetaLower, regularizedBetaUpper } from './internal/special/incomplete-beta'
import { inverseNormal } from './internal/special/inverse-normal'
import { logBinomialMass } from './internal/special/loader'
import { isProbability, type Probability } from './probability'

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
 * Construct a binomial count distribution. Zero trials or a success probability of
 * zero or one give a point mass.
 *
 * Draws consume two 32-bit words for a point mass or when the expected
 * smaller outcome count is below 10, and a variable number otherwise.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for unsupported trials or success probability.
 */
export function binomialDistribution({
  trials,
  successProbability,
}: BinomialDistributionParameters): BinomialDistribution {
  assertIntegerRange('binomialDistribution', 'trials', trials, 0, BINOMIAL_MAX_TRIALS)
  assertParameter(
    'binomialDistribution',
    'successProbability',
    successProbability,
    isProbability(successProbability),
    'a probability in [0, 1]',
  )
  const mean = trials * successProbability
  const variance = mean * (1 - successProbability)
  const deviation = Math.sqrt(variance)
  const singleOutcome = trials === 0 || successProbability === 0 || successProbability === 1

  return integerLatticeMembers({
    kind: 'binomial',
    parameters: { trials, successProbability },
    support: singleOutcome ? { lowerBound: mean, upperBound: mean } : { lowerBound: 0, upperBound: trials },
    logMass: (k) => logBinomialMass(k, trials, successProbability),
    lowerTail: (k) => regularizedBetaUpper(k + 1, trials - k, successProbability),
    upperTail: (k) => regularizedBetaLower(k + 1, trials - k, successProbability),
    quantileEstimate: (p) => mean + deviation * inverseNormal(p),
    moments: { mean, variance, factorialMomentRatio: (k) => (trials - k + 1) * successProbability },
    createDraw: () => binomialDraw(trials, successProbability),
  })
}
