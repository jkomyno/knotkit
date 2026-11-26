import { TspInvalidInputError } from './errors'

declare const localSearchAttemptsBrand: unique symbol

/** Nonnegative safe-integer budget for sampled local-search moves. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type LocalSearchAttempts = number & { readonly [localSearchAttemptsBrand]: true }

/** @throws {TspInvalidInputError} With `INVALID_LOCAL_SEARCH_ATTEMPTS` for an invalid value. */
function make(value: number): LocalSearchAttempts {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TspInvalidInputError(
      'INVALID_LOCAL_SEARCH_ATTEMPTS',
      'localSearchAttempts must be a non-negative safe integer',
    )
  }

  return value as LocalSearchAttempts
}

export const LocalSearchAttempts: { readonly make: typeof make } = Object.freeze({ make })
