import { safeString } from 'knotkit/errors'
import { DistributionInvalidInputError } from '../../errors'
import { isProbability } from '../../probability'

/** The maximum order accepted by distribution moment calculations. */
export const DISTRIBUTION_MAX_MOMENT_ORDER = 64

export function assertEvaluationPoint(kind: string, member: string, x: number): void {
  if (typeof x !== 'number' || Number.isNaN(x)) {
    throw new DistributionInvalidInputError(
      'INVALID_ARGUMENT',
      `${kind}.${member}: x must be a number, received ${safeString(x)}`,
    )
  }
}

export function assertQuantileProbability(kind: string, p: number): void {
  if (!isProbability(p)) {
    throw new DistributionInvalidInputError(
      'INVALID_PROBABILITY',
      `${kind}.quantile: p must be in [0, 1], received ${safeString(p)}`,
    )
  }
}

export function assertMomentOrder(kind: string, order: number): void {
  if (!Number.isInteger(order) || order < 0 || order > DISTRIBUTION_MAX_MOMENT_ORDER) {
    throw new DistributionInvalidInputError(
      'INVALID_MOMENT_ORDER',
      `${kind}.rawMoment: order must be an integer in [0, ${DISTRIBUTION_MAX_MOMENT_ORDER}], received ${safeString(order)}`,
    )
  }
}
