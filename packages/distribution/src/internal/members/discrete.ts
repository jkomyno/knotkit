import type { RandomSource } from 'knotkit/prng'
import type { DiscreteDistribution, DistributionMoments, DistributionSupport } from '../../distribution'
import type { Probability } from '../../probability'
import { clampProbability } from '../probability-clamp'
import { discreteQuantile } from '../quantile-search'
import { openUnitUniform } from '../uniform'
import { assertEvaluationPoint, assertQuantileProbability } from './checks'
import { type MomentsSpec, momentMembers } from './moments'

type Evaluate = (x: number) => number
type Quantile = (p: Probability) => number
type Draw = (random: RandomSource) => number

export interface DiscreteMembersSpec<K extends string, P extends object> {
  readonly kind: K
  readonly parameters: P
  readonly support: DistributionSupport
  readonly mass: { readonly log: Evaluate } | { readonly linear: Evaluate }
  readonly lowerTail: Evaluate
  readonly upperTail: Evaluate
  readonly quantile: { readonly inverse: Quantile } | { readonly integerSearch: { readonly estimate?: Quantile } }
  readonly createDraw?: (quantile: Quantile) => Draw
  readonly moments?: MomentsSpec
}

export function discreteMembers<K extends string, P extends object>(
  spec: DiscreteMembersSpec<K, P> & { readonly moments: MomentsSpec },
): DiscreteDistribution<K, P> & DistributionMoments
export function discreteMembers<K extends string, P extends object>(
  spec: DiscreteMembersSpec<K, P>,
): DiscreteDistribution<K, P>

export function discreteMembers<K extends string, P extends object>(
  spec: DiscreteMembersSpec<K, P>,
): DiscreteDistribution<K, P> {
  const { kind, parameters, support, mass, lowerTail, upperTail } = spec
  const { lowerBound, upperBound } = support
  const massAt = 'linear' in mass ? mass.linear : (x: number): number => Math.exp(mass.log(x))
  const logMassAt = 'log' in mass ? mass.log : (x: number): number => Math.log(mass.linear(x))
  const insideSupport = (x: number): boolean => x >= lowerBound && x <= upperBound
  const cumulativeProbability = (x: number): Probability => {
    assertEvaluationPoint(kind, 'cumulativeProbability', x)
    return clampProbability(x < lowerBound ? 0 : x >= upperBound ? 1 : lowerTail(x))
  }
  const quantileSpec = spec.quantile
  const interiorQuantile =
    'inverse' in quantileSpec
      ? quantileSpec.inverse
      : (p: Probability): number =>
          discreteQuantile(
            kind,
            p,
            lowerBound,
            upperBound,
            cumulativeProbability,
            quantileSpec.integerSearch.estimate?.(p),
          )
  const quantile = (p: Probability): number => {
    assertQuantileProbability(kind, p)

    if (p === 0) {
      return lowerBound
    }

    return p === 1 ? upperBound : interiorQuantile(p)
  }

  return {
    kind,
    parameters,
    support,
    probability: (x) => {
      assertEvaluationPoint(kind, 'probability', x)
      return clampProbability(insideSupport(x) ? massAt(x) : 0)
    },
    logProbability: (x) => {
      assertEvaluationPoint(kind, 'logProbability', x)
      return insideSupport(x) ? logMassAt(x) : -Infinity
    },
    cumulativeProbability,
    survivalProbability: (x) => {
      assertEvaluationPoint(kind, 'survivalProbability', x)
      return clampProbability(x < lowerBound ? 1 : x >= upperBound ? 0 : upperTail(x))
    },
    quantile,
    draw: spec.createDraw?.(quantile) ?? ((random) => interiorQuantile(openUnitUniform(random))),
    ...(spec.moments === undefined ? {} : momentMembers(kind, spec.moments)),
  }
}
