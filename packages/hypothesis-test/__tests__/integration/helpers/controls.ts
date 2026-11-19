import { type ContinuousDistribution, type CumulativeDistribution, Probability } from '@knotkit/distribution'
import { splitmix32 } from '@knotkit/prng'
import { type HypothesisTestResult, chiSquaredGoodnessOfFitTest, kolmogorovSmirnovTest } from '../../../src'
import type { DiscreteFitLaw } from './presets'

export const SAMPLER_FIT_SEED = 2_026_111_903
export const MAX_CONTROL_P_VALUE = 1e-9

// Choose a power-of-two sample size from the mass or CDF gaps between the paired laws.
// The power check in each case certifies this fixed size without looking at the observed draws.
const SAMPLE_SIZE = 4_096
const MINIMUM_EXPECTED_COUNT = 5

// At a fixed cutoff, the shifted sample's empirical CDF is within this distance
// of its CDF with probability at least 0.999 (Hoeffding's inequality).
const CONTROL_MARGIN = Math.sqrt(Math.log(2_000) / (2 * SAMPLE_SIZE))
const CONTINUOUS_PROBES = [0.125, 0.25, 0.5, 0.75, 0.875].map(Probability.make)

interface SamplerFitResult {
  readonly actual: HypothesisTestResult
  readonly control: HypothesisTestResult
  readonly controlBound: number
}

function discreteOutcomes(law: DiscreteFitLaw): readonly number[] {
  if (law.kind === 'probability-table') {
    return law.parameters.values
  }
  const lower = law.quantile(Probability.make(0.0005))
  const upper = law.quantile(Probability.make(0.9995))
  return Array.from({ length: upper - lower + 1 }, (_, i) => lower + i)
}

function discreteBins(reference: DiscreteFitLaw) {
  const outcomes = discreteOutcomes(reference)
  const cutoffs: number[] = []
  const probabilities: Probability[] = []
  let pending: number = reference.cumulativeProbability(outcomes[0] - 1)
  for (const value of outcomes) {
    pending += reference.probability(value)
    const upperTail = reference.survivalProbability(value)
    if (pending * SAMPLE_SIZE >= MINIMUM_EXPECTED_COUNT && upperTail * SAMPLE_SIZE >= MINIMUM_EXPECTED_COUNT) {
      cutoffs.push(value)
      probabilities.push(Probability.make(pending))
      pending = 0
    }
  }
  probabilities.push(reference.survivalProbability(cutoffs.at(-1) ?? -Infinity))
  return { cutoffs, probabilities }
}

function drawSample(law: CumulativeDistribution): Float64Array {
  const random = splitmix32(SAMPLER_FIT_SEED)
  return Float64Array.from({ length: SAMPLE_SIZE }, () => law.draw(random))
}

function countsAtCutoffs(draws: Float64Array, cutoffs: readonly number[]): Uint32Array {
  const counts = new Uint32Array(cutoffs.length + 1)
  for (const value of draws) {
    const index = cutoffs.findIndex((cutoff) => value <= cutoff)
    counts[index === -1 ? cutoffs.length : index] += 1
  }
  return counts
}

function discreteControlPValueBound(
  shifted: CumulativeDistribution,
  cutoffs: readonly number[],
  probabilities: readonly Probability[],
): number {
  let cumulative = 0
  let statistic = 0
  for (let i = 0; i < cutoffs.length; i += 1) {
    cumulative += probabilities[i]
    const gap = Math.abs(shifted.cumulativeProbability(cutoffs[i]) - cumulative)
    const discrepancy = Math.max(0, gap - CONTROL_MARGIN)

    // Coalescing bins at the cutoff can only lower Pearson's statistic.
    statistic = Math.max(statistic, (SAMPLE_SIZE * discrepancy ** 2) / (cumulative * (1 - cumulative)))
  }
  const degreesOfFreedom = cutoffs.length
  if (statistic <= degreesOfFreedom) {
    return 1
  }

  // Chernoff upper bound from the chi-squared moment-generating function.
  return Math.exp((degreesOfFreedom * (1 + Math.log(statistic / degreesOfFreedom)) - statistic) / 2)
}

function discreteFit(reference: DiscreteFitLaw, shifted: CumulativeDistribution) {
  const { cutoffs, probabilities } = discreteBins(reference)
  const options = { minimumExpectedCount: MINIMUM_EXPECTED_COUNT }
  const fit = (law: CumulativeDistribution) =>
    chiSquaredGoodnessOfFitTest(countsAtCutoffs(drawSample(law), cutoffs), probabilities, options)
  return {
    actual: fit(reference),
    control: fit(shifted),
    controlBound: discreteControlPValueBound(shifted, cutoffs, probabilities),
  }
}

function continuousFit(reference: ContinuousDistribution, shifted: CumulativeDistribution) {
  let discrepancy = 0
  for (const probability of CONTINUOUS_PROBES) {
    const cutoff = reference.quantile(probability)
    const gap = Math.abs(shifted.cumulativeProbability(cutoff) - reference.cumulativeProbability(cutoff))
    discrepancy = Math.max(discrepancy, gap - CONTROL_MARGIN)
  }
  return {
    actual: kolmogorovSmirnovTest(drawSample(reference), reference),
    control: kolmogorovSmirnovTest(drawSample(shifted), reference),
    // The limiting two-sided Kolmogorov tail is bounded by its first series term.
    controlBound: 2 * Math.exp(-2 * SAMPLE_SIZE * discrepancy ** 2),
  }
}

export function samplerFit(
  reference: ContinuousDistribution | DiscreteFitLaw,
  shifted: CumulativeDistribution,
): SamplerFitResult {
  return 'density' in reference ? continuousFit(reference, shifted) : discreteFit(reference, shifted)
}
