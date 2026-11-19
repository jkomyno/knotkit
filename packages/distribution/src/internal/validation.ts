import { safeString } from '@knotkit/errors'
import { DistributionInvalidInputError } from '../errors'

/** The maximum order accepted by distribution moment calculations. */
export const DISTRIBUTION_MAX_MOMENT_ORDER = 64

/** Reject a parameter outside its family's domain. */
export function assertParameter(name: string, value: unknown, valid: boolean): void {
  if (!valid) {
    throw new DistributionInvalidInputError(
      'INVALID_PARAMETER',
      `${name} is outside its supported domain: ${safeString(value)}`,
    )
  }
}

/** Reject a `NaN` evaluation point while allowing the support limits at infinity. */
export function assertEvaluationPoint(value: number): void {
  if (Number.isNaN(value)) {
    throw new DistributionInvalidInputError('INVALID_ARGUMENT', 'the evaluation point cannot be NaN')
  }
}

/** Reject a moment order outside the supported integer range. */
export function assertMomentOrder(order: number): void {
  if (!Number.isInteger(order) || order < 0 || order > DISTRIBUTION_MAX_MOMENT_ORDER) {
    throw new DistributionInvalidInputError(
      'INVALID_MOMENT_ORDER',
      `order must be an integer in [0, ${DISTRIBUTION_MAX_MOMENT_ORDER}], received ${safeString(order)}`,
    )
  }
}
