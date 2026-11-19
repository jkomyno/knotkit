import { stirlingSecondKindRow } from '@knotkit/combinatorics'
import type { RandomSource } from '@knotkit/prng'
import type { DiscreteDistribution } from '../distribution'
import type { Probability } from '../probability'
import { clampProbability } from './probability-clamp'
import { discreteQuantile } from './quantile-search'
import { openUnitUniform } from './uniform'
import { assertEvaluationPoint, assertMomentOrder } from './validation'

/** Common integer-support evaluation and public-CDF inversion. */
export function discreteMembers(
  lowerBound: number,
  upperBound: number,
  logMass: (k: number) => number,
  lowerTail: (k: number) => number,
  upperTail: (k: number) => number,
  estimate: (p: Probability) => number,
): Pick<
  DiscreteDistribution,
  'support' | 'logProbability' | 'probability' | 'cumulativeProbability' | 'survivalProbability' | 'quantile'
> {
  const logProbability = (x: number): number => {
    assertEvaluationPoint(x)
    if (!Number.isInteger(x) || x < lowerBound || x > upperBound) {
      return -Infinity
    }
    return lowerBound === upperBound ? 0 : logMass(x)
  }

  const cumulativeProbability = (x: number): Probability => {
    assertEvaluationPoint(x)
    return clampProbability(x < lowerBound ? 0 : x >= upperBound ? 1 : lowerTail(Math.floor(x)))
  }

  return {
    support: Object.freeze({ lowerBound, upperBound }),
    logProbability,
    probability: (x) => clampProbability(Math.exp(logProbability(x))),
    cumulativeProbability,
    survivalProbability: (x) => {
      assertEvaluationPoint(x)
      return clampProbability(x < lowerBound ? 1 : x >= upperBound ? 0 : upperTail(Math.floor(x)))
    },
    quantile: (p) => discreteQuantile(p, lowerBound, upperBound, cumulativeProbability, estimate(p)),
  }
}

/** Convert successive factorial moments to a raw moment using a Stirling row. */
export function rawDiscreteMoment(
  order: number,
  mean: number,
  pointMass: number | undefined,
  factorialMomentRatio: (k: number) => number,
): number {
  assertMomentOrder(order)
  if (order === 0) {
    return 1
  }
  if (order === 1) {
    return mean
  }
  if (pointMass !== undefined) {
    return pointMass ** order
  }
  const row = stirlingSecondKindRow(order)
  let factorialMoment = 1
  let result = 0
  for (let k = 1; k <= order; k += 1) {
    const factor = factorialMomentRatio(k)
    if (factor === 0) {
      break
    }
    factorialMoment *= factor
    result += Number(row[k]) * factorialMoment
  }
  return result
}

/** Consume the inversion uniform and return the only supported value. */
export function pointMassDraw(value: number): (random: RandomSource) => number {
  return (random) => {
    openUnitUniform(random)
    return value
  }
}
