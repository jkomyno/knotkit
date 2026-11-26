import { SlidingWindowMinimumInvalidInputError } from './errors'

declare const windowWidthBrand: unique symbol

/** Positive number of items in one full sliding window. */
// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type WindowWidth = number & { readonly [windowWidthBrand]: true }

/** @throws {SlidingWindowMinimumInvalidInputError} With `INVALID_WIDTH` for an invalid value. */
function make(value: number): WindowWidth {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new SlidingWindowMinimumInvalidInputError('INVALID_WIDTH', 'width must be a positive safe integer')
  }

  return value as WindowWidth
}

export const WindowWidth: { readonly make: typeof make } = Object.freeze({ make })
