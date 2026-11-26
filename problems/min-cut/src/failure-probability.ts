import { MinCutInvalidInputError } from './errors'

declare const failureProbabilityBrand: unique symbol

/** Target probability of missing the minimum cut, strictly between zero and one. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type FailureProbability = number & { readonly [failureProbabilityBrand]: true }

/** @throws {MinCutInvalidInputError} With `INVALID_FAILURE_PROBABILITY` for an invalid value. */
function make(value: number): FailureProbability {
  if (!Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new MinCutInvalidInputError(
      'INVALID_FAILURE_PROBABILITY',
      `targetFailureProbability must be a finite number strictly between 0 and 1, found ${String(value)}`,
    )
  }

  return value as FailureProbability
}

export const FailureProbability: { readonly make: typeof make } = Object.freeze({ make })
