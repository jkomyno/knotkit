import { Probability, binomialDistribution } from 'knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type { AlternativeHypothesisTestResult, HypothesisTestAlternativeOptions } from './hypothesis-test-result'
import { exactCountPValue } from './internal/exact-count-p-value'
import { assertCount, normalizeAlternative } from './internal/validation'

const FAIR_PROBABILITY = Probability.make(0.5)

export interface BinomialTestOptions extends HypothesisTestAlternativeOptions {
  /** Common success probability under the null. Defaults to one half. */
  readonly successProbability?: Probability
}

export interface BinomialTestResult extends AlternativeHypothesisTestResult {
  /** Observed number of successes. */
  readonly statistic: number
  readonly method: 'exact'
}

/**
 * Test the success probability of independent Bernoulli trials. One-sided tails include the observed count.
 * The two-sided test sums all outcomes whose mass is at most that of the observed count, with a relative
 * allowance of 1e-7. Uses O(trials) time and constant working storage.
 *
 * @throws {HypothesisTestInvalidInputError} With `INVALID_COUNT`, `SUCCESSES_EXCEED_TRIALS`, or `INVALID_OPTION`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` outside the supported binomial parameter domain.
 */
export function binomialTest(successes: number, trials: number, options?: BinomialTestOptions): BinomialTestResult {
  const { successProbability = FAIR_PROBABILITY } = options ?? {}

  assertCount(successes, 'successes')
  assertCount(trials, 'trials')

  if (successes > trials) {
    throw new HypothesisTestInvalidInputError('SUCCESSES_EXCEED_TRIALS', 'successes must be at most trials')
  }

  const alternative = normalizeAlternative(options?.alternative)
  const distribution = binomialDistribution({ trials, successProbability })

  return {
    statistic: successes,
    pValue: exactCountPValue(distribution, successes, alternative),
    method: 'exact',
    alternative,
  }
}
