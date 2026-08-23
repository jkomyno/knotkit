import { PrngInvalidInputError } from './errors'

/** A source of random values in the half-open interval `[0, 1)`. */
export type RandomSource = () => number

const UINT32_RANGE = 0x1_0000_0000

/**
 * Draw an integer uniformly from `0..upperExclusive - 1`.
 *
 * Multiplying a source value by 2^32 produces one unsigned 32-bit draw. When
 * the requested range does not divide 2^32 evenly, a direct remainder would
 * make its lowest outcomes slightly more likely. Rejection sampling discards
 * the incomplete high end of the 32-bit range before taking the remainder, so
 * every returned integer has exactly the same number of source draws mapping
 * to it.
 *
 * The source can be seeded or otherwise injected by the caller. Each value is
 * validated at the point it is consumed because a stateful source can become
 * invalid after earlier valid draws.
 *
 * Consumes one source draw in the common case. The rejection region is always
 * smaller than `upperExclusive`, so fewer than half of all draws are rejected
 * and the expected number of draws is below two.
 *
 * @param random - Function returning values in `[0, 1)`.
 * @param upperExclusive - Exclusive upper bound, from 1 through 2^32.
 * @throws {PrngInvalidInputError} With code `INVALID_BOUND` when the bound is
 * not an integer in `1..2^32`, or `INVALID_SOURCE_VALUE` when the source
 * returns a value outside `[0, 1)`.
 */
export function uniformInt(random: RandomSource, upperExclusive: number): number {
  if (!Number.isSafeInteger(upperExclusive) || upperExclusive < 1 || upperExclusive > UINT32_RANGE) {
    throw new PrngInvalidInputError('INVALID_BOUND', 'upperExclusive must be an integer between 1 and 2^32')
  }

  const acceptedRange = Math.floor(UINT32_RANGE / upperExclusive) * upperExclusive

  while (true) {
    const value = random()

    if (!Number.isFinite(value) || value < 0 || value >= 1) {
      throw new PrngInvalidInputError('INVALID_SOURCE_VALUE', 'random source must return a finite number in [0, 1)')
    }

    const draw = Math.floor(value * UINT32_RANGE)

    if (draw < acceptedRange) {
      return draw % upperExclusive
    }
  }
}
