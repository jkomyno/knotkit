import {
  type ContinuousDistributionParametersByKind,
  type CustomDistributionParametersByKind,
  type DiscreteDistributionParametersByKind,
  Probability,
} from '../../../src'

export const discretePresets: DiscreteDistributionParametersByKind = {
  poisson: { mean: 3 },
  binomial: { trials: 10, successProbability: Probability.make(0.3) },
  geometric: { successProbability: Probability.make(0.4) },
  hypergeometric: { populationSize: 40, successCount: 16, sampleSize: 10 },
  'probability-table': { values: [-1, 0, 1], probabilities: [0.25, 0.25, 0.5].map(Probability.make) },
}

export const continuousPresets: ContinuousDistributionParametersByKind = {
  normal: { mean: 1, standardDeviation: 2 },
  'log-normal': { logMean: 1, logStandardDeviation: 0.5 },
  gamma: { shape: 2, rate: 4 },
  exponential: { rate: 2 },
  'chi-squared': { degreesOfFreedom: 5 },
  beta: { alpha: 2, beta: 3 },
  'student-t': { degreesOfFreedom: 4 },
  f: { numeratorDegreesOfFreedom: 3, denominatorDegreesOfFreedom: 7 },
  uniform: { lowerBound: -1, upperBound: 3 },
}

export const customPresets: CustomDistributionParametersByKind = {
  'custom-discrete': { lowerBound: 0, upperBound: 2, probability: () => 1 / 3 },
  'custom-continuous': { lowerBound: 0, upperBound: 1, cumulativeProbability: (x) => x, density: () => 1 },
}
