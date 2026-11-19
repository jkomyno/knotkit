import { type RandomSource, uniformInt } from '@knotkit/prng'
import type { Probability } from '../probability'

const WORD_RANGE = 2 ** 32
const LOW_WORD_RANGE = 2 ** 20

/** Draw the midpoint of one of 2^52 equal bins in (0, 1), using exactly two 32-bit words. */
export function openUnitUniform(random: RandomSource): Probability {
  const high = uniformInt(random, WORD_RANGE)
  const low = uniformInt(random, WORD_RANGE) >>> 12
  return ((high * LOW_WORD_RANGE + low + 0.5) / 2 ** 52) as Probability
}
