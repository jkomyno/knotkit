import type { RandomSource } from 'knotkit/prng'
import { inverseNormal } from '../special/inverse-normal'
import { openUnitUniform } from '../uniform'

/**
 * Marsaglia–Tsang's squeeze rejection sampler for a unit-rate gamma with shape at least one.
 * https://doi.org/10.1145/358407.358414
 */
function gammaAtLeastOne(shape: number, random: RandomSource): number {
  const offset = shape - 1 / 3
  const scale = 1 / (3 * Math.sqrt(offset))

  while (true) {
    const normal = inverseNormal(openUnitUniform(random))
    const displacement = scale * normal

    if (displacement <= -1) {
      continue
    }

    const uniform = openUnitUniform(random)
    const squaredNormal = normal * normal
    const volume = (1 + displacement) ** 3

    if (uniform < 1 - 0.0331 * squaredNormal * squaredNormal) {
      return offset * volume
    }

    const logVolume = 3 * Math.log1p(displacement)
    const correction = logVolume - Math.expm1(logVolume)

    if (Math.log(uniform) < squaredNormal / 2 + offset * correction) {
      return offset * volume
    }
  }
}

/** The log of the unit-rate draw, retaining the shape boost even when its power would underflow. */
export function drawLogUnitGamma(shape: number, random: RandomSource): number {
  if (shape < 1) {
    const boosted = gammaAtLeastOne(shape + 1, random)

    return Math.log(boosted) + Math.log(openUnitUniform(random)) / shape
  }

  return Math.log(gammaAtLeastOne(shape, random))
}

/** An interior gamma draw, rounded up to the smallest positive double if the result underflows. */
export function drawGamma(shape: number, rate: number, random: RandomSource): number {
  if (shape < 1) {
    return Math.max(Number.MIN_VALUE, Math.exp(drawLogUnitGamma(shape, random) - Math.log(rate)))
  }

  return gammaAtLeastOne(shape, random) / rate
}
