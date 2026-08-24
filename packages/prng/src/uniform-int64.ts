import { PrngInvalidInputError } from './errors'

/** A source of unsigned 64-bit random values, such as `xoroshiro128StarStar(...).next`. */
export type RandomSource64 = () => bigint

const UINT64_RANGE = 1n << 64n

/**
 * Draw an integer uniformly from `0..upperExclusive - 1`.
 *
 * This is the 64-bit counterpart of `uniformInt`. It consumes a source that
 * already returns unsigned 64-bit draws, so no floating-point step stands
 * between the generator and the sample, and bounds above 2^32 stay exact.
 *
 * When the requested range does not divide 2^64 evenly, a direct remainder
 * would make its lowest outcomes slightly more likely. Rejection sampling
 * discards the incomplete high end of the 64-bit range before taking the
 * remainder, so every returned integer has exactly the same number of source
 * draws mapping to it.
 *
 * The source can be seeded or otherwise injected by the caller. Each value is
 * validated at the point it is consumed because a stateful source can become
 * invalid after earlier valid draws.
 *
 * Consumes one source draw in the common case. The rejection region is always
 * smaller than `upperExclusive`, so fewer than half of all draws are rejected
 * and the expected number of draws is below two.
 *
 * @param random - Function returning unsigned 64-bit values in `[0, 2^64)`.
 * @param upperExclusive - Exclusive upper bound, from 1 through 2^64.
 * @throws {PrngInvalidInputError} With code `INVALID_BOUND` when the bound is
 * not a bigint in `1..2^64`, or `INVALID_SOURCE_VALUE` when the source returns
 * a value outside `[0, 2^64)`.
 */
export function uniformInt64(random: RandomSource64, upperExclusive: bigint): bigint {
  if (typeof upperExclusive !== 'bigint' || upperExclusive < 1n || upperExclusive > UINT64_RANGE) {
    throw new PrngInvalidInputError('INVALID_BOUND', 'upperExclusive must be a bigint between 1 and 2^64')
  }

  const acceptedRange = (UINT64_RANGE / upperExclusive) * upperExclusive

  while (true) {
    const draw = random()

    if (typeof draw !== 'bigint' || draw < 0n || draw >= UINT64_RANGE) {
      throw new PrngInvalidInputError('INVALID_SOURCE_VALUE', 'random source must return a bigint in [0, 2^64)')
    }

    if (draw < acceptedRange) {
      return draw % upperExclusive
    }
  }
}
