import { type Probability, sampleVariance, studentTDistribution } from 'knotkit/distribution'
import type { HypothesisTestAlternative } from '../hypothesis-test-result'
import { clampPValue } from './validation'

/** Sum of squared deviations from the mean. Defined for a single value, unlike the unbiased variance. */
export function sumOfSquares(sample: ArrayLike<number>): number {
  return sampleVariance(sample, { degreesOfFreedomCorrection: 0 }) * sample.length
}

/** Student's t tail probability in the direction of the alternative. */
export function tPValue(
  statistic: number,
  degreesOfFreedom: number,
  alternative: HypothesisTestAlternative,
): Probability {
  const distribution = studentTDistribution({ degreesOfFreedom })

  if (alternative === 'less') {
    return distribution.cumulativeProbability(statistic)
  }

  if (alternative === 'greater') {
    return distribution.survivalProbability(statistic)
  }

  return clampPValue(2 * distribution.survivalProbability(Math.abs(statistic)))
}
