import type { DistributionMoments } from '../../distribution'
import { assertMomentOrder } from './checks'

export interface MomentsSpec {
  readonly mean: number
  readonly variance: number
  readonly rawMomentFromOrderTwo: (order: number) => number
}

export function momentMembers(
  kind: string,
  { mean, variance, rawMomentFromOrderTwo }: MomentsSpec,
): DistributionMoments {
  return {
    mean,
    variance,
    rawMoment: (order) => {
      assertMomentOrder(kind, order)

      if (order === 0) {
        return 1
      }

      return order === 1 ? mean : rawMomentFromOrderTwo(order)
    },
  }
}
