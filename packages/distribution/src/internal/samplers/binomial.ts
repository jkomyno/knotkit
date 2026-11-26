import type { RandomSource } from 'knotkit/prng'
import { discreteQuantile } from '../quantile-search'
import { regularizedBetaUpper } from '../special/incomplete-beta'
import { logBinomialMass } from '../special/loader'
import { openUnitUniform } from '../uniform'

function inversionDraw(trials: number, p: number): (random: RandomSource) => number {
  const firstMass = Math.exp(trials * Math.log1p(-p))
  const odds = p / (1 - p)

  return (random) => {
    const probability = openUnitUniform(random)

    let remaining: number = probability
    let mass = firstMass

    for (let k = 0; k < trials; k += 1) {
      if (remaining <= mass) {
        return k
      }

      const next = remaining - mass

      if (next === remaining) {
        return discreteQuantile('binomial', probability, 0, trials, (x) =>
          x >= trials ? 1 : regularizedBetaUpper(x + 1, trials - x, p),
        )
      }

      remaining = next
      mass *= ((trials - k) * odds) / (k + 1)
    }

    return trials
  }
}

/**
 * Hörmann's BTRD decomposition, with Loader's mass ratio in the acceptance
 * check. The middle rectangle needs just one open uniform.
 * https://doi.org/10.57938/79ec156b-9c3d-4b5d-a939-07a1846443fd
 */
function rejectionDraw(trials: number, p: number): (random: RandomSource) => number {
  const mean = trials * p
  const deviation = Math.sqrt(mean * (1 - p))
  const width = 1.15 + 2.53 * deviation
  const curvature = -0.0873 + 0.0248 * width + 0.01 * p
  const envelope = (2.83 + 5.1 / width) * deviation
  const squeeze = 0.92 - 4.2 / width
  const middleArea = 0.86 * squeeze
  const mode = Math.floor((trials + 1) * p)
  const logModeMass = logBinomialMass(mode, trials, p)
  const candidate = (centered: number, edgeDistance: number): number =>
    Math.floor(mean + 0.5 + centered * (width + (2 * curvature) / edgeDistance))

  return (random) => {
    for (;;) {
      const selector = openUnitUniform(random)

      if (selector <= middleArea) {
        const centered = selector / squeeze - 0.43

        return candidate(centered, 0.5 - Math.abs(centered))
      }

      // The leftover area is a large rectangle and two reflected strips.
      const extraUniform = openUnitUniform(random)
      const strip = selector < squeeze
      const stripOffset = selector / squeeze - 0.93
      const centered = strip ? (stripOffset < 0 ? -0.5 : 0.5) - stripOffset : extraUniform - 0.5
      const ordinate = strip ? extraUniform * squeeze : selector
      const edgeDistance = 0.5 - Math.abs(centered)
      const k = candidate(centered, edgeDistance)

      if (k < 0 || k > trials) {
        continue
      }

      const logHeight = Math.log((ordinate * envelope) / (width + curvature / edgeDistance ** 2))

      if (logHeight <= logBinomialMass(k, trials, p) - logModeMass) {
        return k
      }
    }
  }
}

/** Reflect about the trial count so inversion and BTRD run with p <= 1/2. */
export function binomialDraw(trials: number, successProbability: number): (random: RandomSource) => number {
  const reflected = successProbability > 0.5
  const p = reflected ? 1 - successProbability : successProbability
  const draw = trials * p < 10 ? inversionDraw(trials, p) : rejectionDraw(trials, p)

  return reflected ? (random) => trials - draw(random) : draw
}
