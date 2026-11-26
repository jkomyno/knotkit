import { stirlingSecondKindRow } from 'knotkit/combinatorics'
import type { RandomSource } from 'knotkit/prng'
import type { DiscreteDistribution, DistributionMoments, DistributionSupport } from '../../distribution'
import type { Probability } from '../../probability'
import { discreteMembers } from './discrete'

type Quantile = (p: Probability) => number

export interface IntegerLatticeMembersSpec<K extends string, P extends object> {
  readonly kind: K
  readonly parameters: P
  readonly support: DistributionSupport
  readonly logMass: (k: number) => number
  readonly lowerTail: (k: number) => number
  readonly upperTail: (k: number) => number
  readonly quantileEstimate: Quantile
  readonly moments: {
    readonly mean: number
    readonly variance: number
    readonly factorialMomentRatio: (k: number) => number
  }
  readonly createDraw?: (quantile: Quantile) => (random: RandomSource) => number
}

function rawMomentFromFactorialMoments(order: number, factorialMomentRatio: (k: number) => number): number {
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

export function integerLatticeMembers<K extends string, P extends object>(
  spec: IntegerLatticeMembersSpec<K, P>,
): DiscreteDistribution<K, P> & DistributionMoments {
  const { kind, parameters, support, logMass, lowerTail, upperTail, moments } = spec
  const singleOutcome = support.lowerBound === support.upperBound

  return discreteMembers({
    kind,
    parameters,
    support,
    mass: {
      log: (x) => {
        if (!Number.isInteger(x)) {
          return -Infinity
        }

        return singleOutcome ? 0 : logMass(x)
      },
    },
    lowerTail: (x) => lowerTail(Math.floor(x)),
    upperTail: (x) => upperTail(Math.floor(x)),
    quantile: singleOutcome
      ? { inverse: () => support.lowerBound }
      : { integerSearch: { estimate: spec.quantileEstimate } },
    createDraw: singleOutcome ? undefined : spec.createDraw,
    moments: {
      mean: moments.mean,
      variance: moments.variance,
      rawMomentFromOrderTwo: (order) =>
        singleOutcome
          ? support.lowerBound ** order
          : rawMomentFromFactorialMoments(order, moments.factorialMomentRatio),
    },
  })
}
