import {
  type ProbabilityTableDistribution,
  type ProbabilityTableDistributionParameters,
  probabilityTableDistribution,
} from './probability-table-distribution'
import {
  type CustomDiscreteDistribution,
  type CustomDiscreteDistributionParameters,
  customDiscreteDistribution,
} from './custom-discrete-distribution'
import {
  type CustomContinuousDistribution,
  type CustomContinuousDistributionParameters,
  customContinuousDistribution,
} from './custom-continuous-distribution'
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
import {
  type StudentTDistribution,
  type StudentTDistributionParameters,
  studentTDistribution,
} from './student-t-distribution'
import { type FDistribution, type FDistributionParameters, fDistribution } from './f-distribution'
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
export const DISCRETE_DISTRIBUTION_KINDS: readonly [
  'poisson',
  'binomial',
  'geometric',
  'hypergeometric',
  'probability-table',
] = Object.freeze(['poisson', 'binomial', 'geometric', 'hypergeometric', 'probability-table'] as const)

export type DiscreteDistributionKind = (typeof DISCRETE_DISTRIBUTION_KINDS)[number]

export interface DiscreteDistributionParametersByKind {
  readonly poisson: PoissonDistributionParameters
  readonly binomial: BinomialDistributionParameters
  readonly geometric: GeometricDistributionParameters
  readonly hypergeometric: HypergeometricDistributionParameters
  readonly 'probability-table': ProbabilityTableDistributionParameters
}

interface DiscreteDistributionByKind {
  readonly poisson: PoissonDistribution
  readonly binomial: BinomialDistribution
  readonly geometric: GeometricDistribution
  readonly hypergeometric: HypergeometricDistribution
  readonly 'probability-table': ProbabilityTableDistribution
}

/** Construct each discrete family from the same parameter shape it returns. */
export const __DISCRETE_DISTRIBUTION_LAYOUTS: {
  readonly [Kind in DiscreteDistributionKind]: (
    parameters: Readonly<DiscreteDistributionParametersByKind[Kind]>,
  ) => DiscreteDistributionByKind[Kind]
} = Object.freeze({
  poisson: poissonDistribution,
  binomial: binomialDistribution,
  geometric: geometricDistribution,
  hypergeometric: hypergeometricDistribution,
  'probability-table': probabilityTableDistribution,
})

/** The continuous distribution families in the order used by the construction table. */
export const CONTINUOUS_DISTRIBUTION_KINDS: readonly [
  'normal',
  'log-normal',
  'gamma',
  'exponential',
  'chi-squared',
  'beta',
  'student-t',
  'f',
  'uniform',
] = Object.freeze([
  'normal',
  'log-normal',
  'gamma',
  'exponential',
  'chi-squared',
  'beta',
  'student-t',
  'f',
  'uniform',
] as const)

export type ContinuousDistributionKind = (typeof CONTINUOUS_DISTRIBUTION_KINDS)[number]

export interface ContinuousDistributionParametersByKind {
  readonly normal: NormalDistributionParameters
  readonly 'log-normal': LogNormalDistributionParameters
  readonly gamma: GammaDistributionParameters
  readonly exponential: ExponentialDistributionParameters
  readonly 'chi-squared': ChiSquaredDistributionParameters
  readonly beta: BetaDistributionParameters
  readonly 'student-t': StudentTDistributionParameters
  readonly f: FDistributionParameters
  readonly uniform: UniformDistributionParameters
}

interface ContinuousDistributionByKind {
  readonly normal: NormalDistribution
  readonly 'log-normal': LogNormalDistribution
  readonly gamma: GammaDistribution
  readonly exponential: ExponentialDistribution
  readonly 'chi-squared': ChiSquaredDistribution
  readonly beta: BetaDistribution
  readonly 'student-t': StudentTDistribution
  readonly f: FDistribution
  readonly uniform: UniformDistribution
}

/** Construct each continuous family from the same parameter shape it returns. */
export const __CONTINUOUS_DISTRIBUTION_LAYOUTS: {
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
  'student-t': studentTDistribution,
  f: fDistribution,
  uniform: uniformDistribution,
})

/** Families with callback parameters supplied by the caller. */
export const CUSTOM_DISTRIBUTION_KINDS: readonly ['custom-discrete', 'custom-continuous'] = Object.freeze([
  'custom-discrete',
  'custom-continuous',
] as const)

export type CustomDistributionKind = (typeof CUSTOM_DISTRIBUTION_KINDS)[number]

export interface CustomDistributionParametersByKind {
  readonly 'custom-discrete': CustomDiscreteDistributionParameters
  readonly 'custom-continuous': CustomContinuousDistributionParameters
}

interface CustomDistributionByKind {
  readonly 'custom-discrete': CustomDiscreteDistribution
  readonly 'custom-continuous': CustomContinuousDistribution
}

/** Construct a distribution from callback parameters in memory. */
export const __CUSTOM_DISTRIBUTION_LAYOUTS: {
  readonly [Kind in CustomDistributionKind]: (
    parameters: Readonly<CustomDistributionParametersByKind[Kind]>,
  ) => CustomDistributionByKind[Kind]
} = Object.freeze({
  'custom-discrete': customDiscreteDistribution,
  'custom-continuous': customContinuousDistribution,
})
