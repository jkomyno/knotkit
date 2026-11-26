import type { RandomSource } from 'knotkit/prng'
import type { ContinuousDistribution, DistributionMoments, DistributionSupport } from '../../distribution'
import type { Probability } from '../../probability'
import { clampProbability } from '../probability-clamp'
import { continuousQuantile } from '../quantile-search'
import { openUnitUniform } from '../uniform'
import { assertEvaluationPoint, assertQuantileProbability } from './checks'
import { type MomentsSpec, momentMembers } from './moments'

type Evaluate = (x: number) => number

export interface ContinuousMembersSpec<K extends string, P extends object> {
  readonly kind: K
  readonly parameters: P
  readonly support: DistributionSupport
  readonly logDensity: Evaluate
  readonly density?: Evaluate
  readonly lowerTail: Evaluate
  readonly upperTail?: Evaluate
  readonly quantile:
    | { readonly inverse: (p: Probability) => number }
    | {
        readonly search: {
          readonly estimate?: (p: Probability) => number
          readonly logDensityDerivative?: Evaluate
        }
      }
  readonly draw?: (random: RandomSource) => number
  readonly moments?: MomentsSpec
}

export function continuousMembers<K extends string, P extends object>(
  spec: ContinuousMembersSpec<K, P> & { readonly moments: MomentsSpec },
): ContinuousDistribution<K, P> & DistributionMoments
export function continuousMembers<K extends string, P extends object>(
  spec: ContinuousMembersSpec<K, P>,
): ContinuousDistribution<K, P>

export function continuousMembers<K extends string, P extends object>(
  spec: ContinuousMembersSpec<K, P>,
): ContinuousDistribution<K, P> {
  const { kind, parameters, support, logDensity: logDensityAt, lowerTail } = spec
  const { lowerBound, upperBound } = support
  const densityAt = spec.density ?? ((x: number): number => Math.exp(logDensityAt(x)))
  const upperTail = spec.upperTail ?? ((x: number): number => 1 - lowerTail(x))
  const outsideDensitySupport = (x: number): boolean => !Number.isFinite(x) || x < lowerBound || x > upperBound
  const density = (x: number): number => {
    assertEvaluationPoint(kind, 'density', x)
    return outsideDensitySupport(x) ? 0 : densityAt(x)
  }
  const cumulativeProbability = (x: number): Probability => {
    assertEvaluationPoint(kind, 'cumulativeProbability', x)
    return clampProbability(x <= lowerBound ? 0 : x >= upperBound ? 1 : lowerTail(x))
  }
  const survivalProbability = (x: number): Probability => {
    assertEvaluationPoint(kind, 'survivalProbability', x)
    return clampProbability(x <= lowerBound ? 1 : x >= upperBound ? 0 : upperTail(x))
  }
  const quantileSpec = spec.quantile
  const interiorQuantile =
    'inverse' in quantileSpec
      ? quantileSpec.inverse
      : (p: Probability): number =>
          continuousQuantile(
            kind,
            p,
            lowerBound,
            upperBound,
            cumulativeProbability,
            density,
            quantileSpec.search.estimate?.(p),
            spec.upperTail === undefined ? undefined : survivalProbability,
            quantileSpec.search.logDensityDerivative,
          )

  return {
    kind,
    parameters,
    support,
    density,
    logDensity: (x) => {
      assertEvaluationPoint(kind, 'logDensity', x)
      return outsideDensitySupport(x) ? -Infinity : logDensityAt(x)
    },
    cumulativeProbability,
    survivalProbability,
    quantile: (p) => {
      assertQuantileProbability(kind, p)

      if (p === 0) {
        return lowerBound
      }

      return p === 1 ? upperBound : interiorQuantile(p)
    },
    draw: spec.draw ?? ((random) => interiorQuantile(openUnitUniform(random))),
    ...(spec.moments === undefined ? {} : momentMembers(kind, spec.moments)),
  }
}
