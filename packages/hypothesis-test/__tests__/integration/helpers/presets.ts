import {
  CONTINUOUS_DISTRIBUTION_KINDS,
  __CONTINUOUS_DISTRIBUTION_LAYOUTS,
  CUSTOM_DISTRIBUTION_KINDS,
  __CUSTOM_DISTRIBUTION_LAYOUTS,
  type ContinuousDistribution,
  type ContinuousDistributionKind,
  type ContinuousDistributionParametersByKind,
  type CumulativeDistribution,
  type CustomDiscreteDistribution,
  type CustomDistributionKind,
  type CustomDistributionParametersByKind,
  DISCRETE_DISTRIBUTION_KINDS,
  __DISCRETE_DISTRIBUTION_LAYOUTS,
  type DiscreteDistributionKind,
  type DiscreteDistributionParametersByKind,
  Probability,
} from 'knotkit/distribution'
import { layoutRows } from 'knotkit/testing'

interface FitPreset<Parameters> {
  readonly label: string
  readonly reference: Parameters
  readonly shifted: Parameters
}

type FitPresets<ParametersByKind> = {
  readonly [Kind in keyof ParametersByKind]: readonly FitPreset<ParametersByKind[Kind]>[]
}

export type DiscreteFitLaw =
  | ReturnType<(typeof __DISCRETE_DISTRIBUTION_LAYOUTS)[DiscreteDistributionKind]>
  | CustomDiscreteDistribution

interface FitCase {
  readonly name: string
  readonly reference: DiscreteFitLaw | ContinuousDistribution
  readonly shifted: CumulativeDistribution
}

const discretePresets: FitPresets<DiscreteDistributionParametersByKind> = {
  poisson: [
    { label: 'inversion', reference: { mean: 3 }, shifted: { mean: 7 } },
    { label: 'transformed rejection', reference: { mean: 50 }, shifted: { mean: 65 } },
  ],
  binomial: [
    {
      label: 'inversion',
      reference: { trials: 20, successProbability: Probability.make(0.3) },
      shifted: { trials: 20, successProbability: Probability.make(0.1) },
    },
    {
      label: 'reflected inversion',
      reference: { trials: 20, successProbability: Probability.make(0.7) },
      shifted: { trials: 20, successProbability: Probability.make(0.9) },
    },
    {
      label: 'transformed rejection',
      reference: { trials: 1_000, successProbability: Probability.make(0.3) },
      shifted: { trials: 1_000, successProbability: Probability.make(0.36) },
    },
    {
      label: 'reflected transformed rejection',
      reference: { trials: 1_000, successProbability: Probability.make(0.7) },
      shifted: { trials: 1_000, successProbability: Probability.make(0.64) },
    },
  ],
  geometric: [
    {
      label: 'inversion',
      reference: { successProbability: Probability.make(0.25) },
      shifted: { successProbability: Probability.make(0.6) },
    },
  ],
  hypergeometric: [
    {
      label: 'inversion near zero',
      reference: { populationSize: 1_000, successCount: 400, sampleSize: 5 },
      shifted: { populationSize: 1_000, successCount: 700, sampleSize: 5 },
    },
    {
      label: 'inversion near the population size',
      reference: { populationSize: 1_000, successCount: 400, sampleSize: 995 },
      shifted: { populationSize: 1_000, successCount: 401, sampleSize: 995 },
    },
    {
      label: 'ratio-of-uniforms rejection',
      reference: { populationSize: 1_000, successCount: 400, sampleSize: 200 },
      shifted: { populationSize: 1_000, successCount: 500, sampleSize: 200 },
    },
    {
      label: 'reflected ratio-of-uniforms rejection',
      reference: { populationSize: 1_000, successCount: 600, sampleSize: 800 },
      shifted: { populationSize: 1_000, successCount: 580, sampleSize: 800 },
    },
  ],
  'probability-table': [
    {
      label: 'inversion on noninteger outcomes',
      reference: { values: [-3, 0.5, 4, 7], probabilities: [0.125, 0.25, 0.25, 0.375].map(Probability.make) },
      shifted: { values: [-3, 0.5, 4, 7], probabilities: [0.375, 0.25, 0.25, 0.125].map(Probability.make) },
    },
  ],
}

const continuousPresets: FitPresets<ContinuousDistributionParametersByKind> = {
  normal: [
    {
      label: 'inversion',
      reference: { mean: -2, standardDeviation: 1.5 },
      shifted: { mean: -1, standardDeviation: 1.5 },
    },
  ],
  'log-normal': [
    {
      label: 'inversion',
      reference: { logMean: 0.1, logStandardDeviation: 0.5 },
      shifted: { logMean: 0.5, logStandardDeviation: 0.5 },
    },
  ],
  gamma: [
    {
      label: 'rejection with small-shape boost',
      reference: { shape: 0.3, rate: 2 },
      shifted: { shape: 0.8, rate: 2 },
    },
    {
      label: 'rejection at shape 30',
      reference: { shape: 30, rate: 2 },
      shifted: { shape: 30, rate: 3 },
    },
  ],
  exponential: [{ label: 'inversion', reference: { rate: 2 }, shifted: { rate: 5 } }],
  'chi-squared': [
    {
      label: 'rejection with small-shape boost',
      reference: { degreesOfFreedom: 1 },
      shifted: { degreesOfFreedom: 1.8 },
    },
    { label: 'rejection at shape 15', reference: { degreesOfFreedom: 30 }, shifted: { degreesOfFreedom: 40 } },
  ],
  beta: [
    { label: 'ratio of two gammas', reference: { alpha: 2, beta: 5 }, shifted: { alpha: 3.5, beta: 4 } },
    { label: 'one shape below one', reference: { alpha: 0.4, beta: 3 }, shifted: { alpha: 0.9, beta: 3 } },
    { label: 'both shapes below one', reference: { alpha: 0.3, beta: 0.4 }, shifted: { alpha: 0.7, beta: 0.3 } },
  ],
  'student-t': [
    {
      label: 'normal over square root of chi-squared',
      reference: { degreesOfFreedom: 4 },
      shifted: { degreesOfFreedom: 0.5 },
    },
    {
      label: 'heavy tail below two degrees',
      reference: { degreesOfFreedom: 1.5 },
      shifted: { degreesOfFreedom: 0.5 },
    },
  ],
  f: [
    {
      label: 'ratio of scaled chi-squared draws',
      reference: { numeratorDegreesOfFreedom: 5, denominatorDegreesOfFreedom: 12 },
      shifted: { numeratorDegreesOfFreedom: 12, denominatorDegreesOfFreedom: 12 },
    },
  ],
  uniform: [
    {
      label: 'inversion',
      reference: { lowerBound: -2, upperBound: 3 },
      shifted: { lowerBound: -0.5, upperBound: 4.5 },
    },
  ],
}

function geometricCallbacks(successProbability: number): CustomDistributionParametersByKind['custom-discrete'] {
  const logFailure = Math.log1p(-successProbability)

  return {
    lowerBound: 0,
    upperBound: Infinity,
    probability: (x) => successProbability * Math.exp(x * logFailure),
    cumulativeProbability: (x) => -Math.expm1((x + 1) * logFailure),
  }
}

const customPresets: FitPresets<CustomDistributionParametersByKind> = {
  'custom-discrete': [
    {
      label: 'inversion with a cumulative callback',
      reference: geometricCallbacks(0.25),
      shifted: geometricCallbacks(0.6),
    },
  ],
  'custom-continuous': [
    {
      label: 'inversion with a derived quantile',
      reference: { lowerBound: 0, upperBound: 1, density: () => 1, cumulativeProbability: (x) => x },
      shifted: { lowerBound: 0.5, upperBound: 1.5, density: () => 1, cumulativeProbability: (x) => x - 0.5 },
    },
  ],
}

function fitCases<Parameters>(
  kind: string,
  presets: readonly FitPreset<Parameters>[],
  create: (parameters: Readonly<Parameters>) => FitCase['reference'],
): FitCase[] {
  return presets.map(({ label, reference, shifted }) => ({
    name: `${kind} ${label}`,
    reference: create(reference),
    shifted: create(shifted),
  }))
}

function discreteCases<Kind extends DiscreteDistributionKind>(kind: Kind): FitCase[] {
  return fitCases(kind, discretePresets[kind], __DISCRETE_DISTRIBUTION_LAYOUTS[kind])
}

function continuousCases<Kind extends ContinuousDistributionKind>(kind: Kind): FitCase[] {
  return fitCases(kind, continuousPresets[kind], __CONTINUOUS_DISTRIBUTION_LAYOUTS[kind])
}

function customCases<Kind extends CustomDistributionKind>(kind: Kind): FitCase[] {
  return fitCases(kind, customPresets[kind], __CUSTOM_DISTRIBUTION_LAYOUTS[kind])
}

export const samplerFitCases: readonly FitCase[] = [
  ...layoutRows(DISCRETE_DISTRIBUTION_KINDS, __DISCRETE_DISTRIBUTION_LAYOUTS).flatMap(([kind]) => discreteCases(kind)),
  ...layoutRows(CONTINUOUS_DISTRIBUTION_KINDS, __CONTINUOUS_DISTRIBUTION_LAYOUTS).flatMap(([kind]) =>
    continuousCases(kind),
  ),
  ...layoutRows(CUSTOM_DISTRIBUTION_KINDS, __CUSTOM_DISTRIBUTION_LAYOUTS).flatMap(([kind]) => customCases(kind)),
]
