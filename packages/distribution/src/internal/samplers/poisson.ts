import type { RandomSource } from 'knotkit/prng'
import type { Probability } from '../../probability'
import { logPoissonMass } from '../special/loader'
import { openUnitUniform } from '../uniform'

/** Sequential inversion below mean 10, consuming one open uniform. */
export function poissonInversionDraw(
  mean: number,
  quantile: (p: Probability) => number,
): (random: RandomSource) => number {
  const firstMass = Math.exp(-mean)

  return (random) => {
    const probability = openUnitUniform(random)

    let remaining: number = probability
    let mass = firstMass
    let k = 0

    while (remaining > mass) {
      const next = remaining - mass

      if (next === remaining) {
        // A rounded mass sum can fall a little short of one.
        return quantile(probability)
      }

      remaining = next
      k += 1
      mass *= mean / k
    }

    return k
  }
}

/**
 * Hörmann's PTRS transformed rejection with squeeze, substituting the
 * stable log Poisson mass in the remaining acceptance decision.
 * https://doi.org/10.57938/feb80d49-2db4-4305-bf0f-09b35b3f45f1
 */
export function poissonRejectionDraw(mean: number): (random: RandomSource) => number {
  const width = 0.931 + 2.53 * Math.sqrt(mean)
  const curvature = -0.059 + 0.02483 * width
  const envelope = 1.1239 + 1.1328 / (width - 3.4)
  const squeeze = 0.9277 - 3.6224 / (width - 2)

  return (random) => {
    for (;;) {
      const centered = openUnitUniform(random) - 0.5
      const ordinate = openUnitUniform(random)
      const edgeDistance = 0.5 - Math.abs(centered)
      const k = Math.floor(mean + 0.43 + centered * (width + (2 * curvature) / edgeDistance))

      if (k < 0 || !Number.isSafeInteger(k) || (edgeDistance < 0.013 && ordinate > edgeDistance)) {
        continue
      }

      if (edgeDistance >= 0.07 && ordinate <= squeeze) {
        return k
      }

      const logHeight = Math.log((ordinate * envelope) / (width + curvature / edgeDistance ** 2))

      if (logHeight <= logPoissonMass(k, mean)) {
        return k
      }
    }
  }
}
