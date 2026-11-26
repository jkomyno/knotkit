import { MinCutInvalidInputError } from './errors'

declare const trialCountBrand: unique symbol

/** Number of independent top-level min-cut trials. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type TrialCount = number & { readonly [trialCountBrand]: true }

/** @throws {MinCutInvalidInputError} With `INVALID_TRIAL_COUNT` for an invalid value. */
function make(value: number): TrialCount {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new MinCutInvalidInputError(
      'INVALID_TRIAL_COUNT',
      `trials must be a positive safe integer, found ${String(value)}`,
    )
  }

  return value as TrialCount
}

export const TrialCount: { readonly make: typeof make } = Object.freeze({ make })
