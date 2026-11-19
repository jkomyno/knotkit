import type { ChiSquaredGoodnessOfFitTestResult } from '@knotkit/hypothesis-test'

// Fix the seed before running each paired study.
export const STUDY_SEED = 20261119
export const ACCEPT_P_VALUE = 1e-3
export const REJECT_P_VALUE = 1e-9

/*
 * An event that is a union of retained categories lower-bounds Pearson's statistic by
 * n times the squared deviation in its observed frequency divided by p(1 - p).
 * Take half the control-to-null shift as the deviation. The chi-squared moment-generating
 * function at 1/4 bounds its 1e-9 upper-tail cutoff by 4 log(1e9) + 2 df log(2).
 * Hoeffding bounds the chance a random control falls short of that deviation by
 * exp(-2 n times the squared deviation). The chosen trial counts satisfy both bounds,
 * with enough observations to keep the event boundary after pooling.
 */

export function countsOf(trials: number, categories: number, draw: () => number): Uint32Array {
  const counts = new Uint32Array(categories)
  for (let trial = 0; trial < trials; trial += 1) {
    counts[draw()] += 1
  }
  return counts
}

export function fitEvidence(label: string, result: ChiSquaredGoodnessOfFitTestResult): string {
  return `${label}, seed ${STUDY_SEED}, chi-squared ${result.statistic}, df ${result.degreesOfFreedom}`
}
