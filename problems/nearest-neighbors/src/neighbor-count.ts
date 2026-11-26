import { NearestNeighborsInvalidInputError } from './errors'

declare const neighborCountBrand: unique symbol

/** Maximum number of neighbors requested by a search. Zero requests an empty result. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type NeighborCount = number & { readonly [neighborCountBrand]: true }

/** @throws {NearestNeighborsInvalidInputError} With `INVALID_OPTIONS` for an invalid value. */
function make(value: number): NeighborCount {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new NearestNeighborsInvalidInputError('INVALID_OPTIONS', 'k must be a nonnegative safe integer')
  }

  return value as NeighborCount
}

export const NeighborCount: { readonly make: typeof make } = Object.freeze({ make })
