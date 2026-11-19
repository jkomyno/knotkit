import type { DiscreteDistribution, Probability } from '@knotkit/distribution'
import type { HypothesisTestAlternative } from '../hypothesis-test-result'
import { clampPValue } from './validation'

// R counts masses within this relative allowance as equally likely.
const LOG_MASS_ALLOWANCE = Math.log1p(1e-7)

/** Sum the selected finite support in log space, including the observed count in each tail. */
export function exactCountPValue(
  { support: { lowerBound, upperBound }, logProbability }: Pick<DiscreteDistribution, 'support' | 'logProbability'>,
  observed: number,
  alternative: HypothesisTestAlternative,
): Probability {
  const first = alternative === 'greater' ? Math.max(observed, lowerBound) : lowerBound
  const last = alternative === 'less' ? Math.min(observed, upperBound) : upperBound
  const cutoff = alternative === 'two-sided' ? logProbability(observed) + LOG_MASS_ALLOWANCE : Infinity

  let maximum = -Infinity
  let included = 0
  for (let count = first; count <= last; count += 1) {
    const logMass = logProbability(count)
    if (logMass <= cutoff) {
      maximum = Math.max(maximum, logMass)
      included += 1
    }
  }
  if (maximum === -Infinity) {
    return clampPValue(0)
  }
  if (included === upperBound - lowerBound + 1) {
    return clampPValue(1)
  }

  let sum = 0
  let correction = 0
  for (let count = first; count <= last; count += 1) {
    const logMass = logProbability(count)
    if (logMass <= cutoff) {
      const term = Math.exp(logMass - maximum) - correction
      const next = sum + term
      correction = next - sum - term
      sum = next
    }
  }
  return clampPValue(Math.exp(maximum + Math.log(sum)))
}
