import type { ContinuousDistribution, DistributionSupport } from '../distribution'
import { clampProbability } from './probability-clamp'
import { assertEvaluationPoint } from './validation'

export const REAL_SUPPORT: DistributionSupport = Object.freeze({ lowerBound: -Infinity, upperBound: Infinity })
export const NONNEGATIVE_SUPPORT: DistributionSupport = Object.freeze({ lowerBound: 0, upperBound: Infinity })
export const UNIT_INTERVAL_SUPPORT: DistributionSupport = Object.freeze({ lowerBound: 0, upperBound: 1 })

type Evaluation = Pick<
  ContinuousDistribution,
  'density' | 'logDensity' | 'cumulativeProbability' | 'survivalProbability'
>
type Evaluate = (value: number) => number

/** Apply the common evaluation boundaries before calling a family's numerical functions. */
export function continuousEvaluation(
  { lowerBound, upperBound }: DistributionSupport,
  logDensityAt: Evaluate,
  lowerTail: Evaluate,
  upperTail: Evaluate,
  densityAt: Evaluate = (x) => Math.exp(logDensityAt(x)),
): Evaluation {
  const outsideDensitySupport = (x: number): boolean => !Number.isFinite(x) || x < lowerBound || x > upperBound
  return {
    density: (x) => {
      assertEvaluationPoint(x)
      return outsideDensitySupport(x) ? 0 : densityAt(x)
    },
    logDensity: (x) => {
      assertEvaluationPoint(x)
      return outsideDensitySupport(x) ? -Infinity : logDensityAt(x)
    },
    cumulativeProbability: (x) => {
      assertEvaluationPoint(x)
      return clampProbability(x <= lowerBound ? 0 : x >= upperBound ? 1 : lowerTail(x))
    },
    survivalProbability: (x) => {
      assertEvaluationPoint(x)
      return clampProbability(x <= lowerBound ? 1 : x >= upperBound ? 0 : upperTail(x))
    },
  }
}
