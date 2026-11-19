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
