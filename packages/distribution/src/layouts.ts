import { type NormalDistribution, type NormalDistributionParameters, normalDistribution } from './normal-distribution'
import {
  type LogNormalDistribution,
  type LogNormalDistributionParameters,
  logNormalDistribution,
} from './log-normal-distribution'
import { type GammaDistribution, type GammaDistributionParameters, gammaDistribution } from './gamma-distribution'
import {
  type ExponentialDistribution,
  type ExponentialDistributionParameters,
  exponentialDistribution,
} from './exponential-distribution'
import {
  type ChiSquaredDistribution,
  type ChiSquaredDistributionParameters,
  chiSquaredDistribution,
} from './chi-squared-distribution'
import { type BetaDistribution, type BetaDistributionParameters, betaDistribution } from './beta-distribution'
import {
  type UniformDistribution,
  type UniformDistributionParameters,
  uniformDistribution,
} from './uniform-distribution'
import {
  type BinomialDistribution,
  type BinomialDistributionParameters,
  binomialDistribution,
} from './binomial-distribution'
import {
  type GeometricDistribution,
  type GeometricDistributionParameters,
  geometricDistribution,
} from './geometric-distribution'
import {
  type HypergeometricDistribution,
  type HypergeometricDistributionParameters,
  hypergeometricDistribution,
} from './hypergeometric-distribution'
import {
  type PoissonDistribution,
  type PoissonDistributionParameters,
  poissonDistribution,
} from './poisson-distribution'

/** The discrete distribution families in the order used by the construction table. */
export const DISCRETE_DISTRIBUTION_KINDS: readonly ['poisson', 'binomial', 'geometric', 'hypergeometric'] =
  Object.freeze(['poisson', 'binomial', 'geometric', 'hypergeometric'] as const)

export type DiscreteDistributionKind = (typeof DISCRETE_DISTRIBUTION_KINDS)[number]

export interface DiscreteDistributionParametersByKind {
  readonly poisson: PoissonDistributionParameters
  readonly binomial: BinomialDistributionParameters
  readonly geometric: GeometricDistributionParameters
  readonly hypergeometric: HypergeometricDistributionParameters
}

interface DiscreteDistributionByKind {
  readonly poisson: PoissonDistribution
  readonly binomial: BinomialDistribution
  readonly geometric: GeometricDistribution
  readonly hypergeometric: HypergeometricDistribution
}

/** Construct each discrete family from the same parameter shape it returns. */
export const DISCRETE_DISTRIBUTION_LAYOUTS: {
  readonly [Kind in DiscreteDistributionKind]: (
    parameters: Readonly<DiscreteDistributionParametersByKind[Kind]>,
  ) => DiscreteDistributionByKind[Kind]
} = Object.freeze({
  poisson: poissonDistribution,
  binomial: binomialDistribution,
  geometric: geometricDistribution,
  hypergeometric: hypergeometricDistribution,
})

/** The continuous distribution families in the order used by the construction table. */
export const CONTINUOUS_DISTRIBUTION_KINDS: readonly [
  'normal',
  'log-normal',
  'gamma',
  'exponential',
  'chi-squared',
  'beta',
  'uniform',
] = Object.freeze(['normal', 'log-normal', 'gamma', 'exponential', 'chi-squared', 'beta', 'uniform'] as const)

export type ContinuousDistributionKind = (typeof CONTINUOUS_DISTRIBUTION_KINDS)[number]

export interface ContinuousDistributionParametersByKind {
  readonly normal: NormalDistributionParameters
  readonly 'log-normal': LogNormalDistributionParameters
  readonly gamma: GammaDistributionParameters
  readonly exponential: ExponentialDistributionParameters
  readonly 'chi-squared': ChiSquaredDistributionParameters
  readonly beta: BetaDistributionParameters
  readonly uniform: UniformDistributionParameters
}

interface ContinuousDistributionByKind {
  readonly normal: NormalDistribution
  readonly 'log-normal': LogNormalDistribution
  readonly gamma: GammaDistribution
  readonly exponential: ExponentialDistribution
  readonly 'chi-squared': ChiSquaredDistribution
  readonly beta: BetaDistribution
  readonly uniform: UniformDistribution
}

/** Construct each continuous family from the same parameter shape it returns. */
export const CONTINUOUS_DISTRIBUTION_LAYOUTS: {
  readonly [Kind in ContinuousDistributionKind]: (
    parameters: Readonly<ContinuousDistributionParametersByKind[Kind]>,
  ) => ContinuousDistributionByKind[Kind]
} = Object.freeze({
  normal: normalDistribution,
  'log-normal': logNormalDistribution,
  gamma: gammaDistribution,
  exponential: exponentialDistribution,
  'chi-squared': chiSquaredDistribution,
  beta: betaDistribution,
  uniform: uniformDistribution,
})
