import { DistributionInvalidInputError } from './errors'

declare const probabilityBrand: unique symbol

/** A number in the closed unit interval, checked by {@link Probability.make}. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type Probability = number & { readonly [probabilityBrand]: true }

export function isProbability(value: number): value is Probability {
  return Number.isFinite(value) && value >= 0 && value <= 1
}

/** @throws {DistributionInvalidInputError} With `INVALID_PROBABILITY` outside the closed unit interval. */
function make(value: number): Probability {
  if (!isProbability(value)) {
    throw new DistributionInvalidInputError(
      'INVALID_PROBABILITY',
      `probability must be a number in [0, 1], received ${String(value)}`,
    )
  }

  return value
}

/** Checked constructor for the opaque {@link Probability} scalar. */
export const Probability: { readonly make: typeof make } = Object.freeze({ make })
