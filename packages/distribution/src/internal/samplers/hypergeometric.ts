import type { RandomSource } from 'knotkit/prng'
import { logHypergeometricMass } from '../special/loader'
import { openUnitUniform } from '../uniform'

export function hypergeometricMode(populationSize: number, successCount: number, sampleSize: number): number {
  return Math.floor(((sampleSize + 1) * (successCount + 1)) / (populationSize + 2))
}

export type HypergeometricMassRatio = (k: number, direction: -1 | 1) => number

/** Ratio of the adjacent mass to the mass at k, in the specified direction. */
export function hypergeometricMassRatio(
  populationSize: number,
  successCount: number,
  sampleSize: number,
): HypergeometricMassRatio {
  const outsideBoth = populationSize - successCount - sampleSize

  return (k, direction) =>
    direction === -1
      ? (k * (outsideBoth + k)) / ((successCount - k + 1) * (sampleSize - k + 1))
      : ((successCount - k) * (sampleSize - k)) / ((k + 1) * (outsideBoth + k + 1))
}

/** Invert the weights relative to the mode. The narrow support holds at most ten outcomes. */
export function hypergeometricInversionDraw(
  lower: number,
  upper: number,
  mode: number,
  ratio: HypergeometricMassRatio,
): (random: RandomSource) => number {
  const weights = new Float64Array(upper - lower + 1)
  const modeIndex = mode - lower

  weights[modeIndex] = 1

  for (let i = modeIndex; i > 0; i -= 1) {
    weights[i - 1] = weights[i] * ratio(lower + i, -1)
  }

  for (let i = modeIndex; i < weights.length - 1; i += 1) {
    weights[i + 1] = weights[i] * ratio(lower + i, 1)
  }

  for (let i = 1; i < weights.length; i += 1) {
    weights[i] += weights[i - 1]
  }

  const total = weights[weights.length - 1]

  return (random) => {
    const target = openUnitUniform(random) * total

    let index = 0

    while (weights[index] < target) {
      index += 1
    }

    return lower + index
  }
}

/**
 * Stadlober's ratio of uniforms envelope for the hypergeometric distribution (HRUA).
 * Uses its full support and Loader's log-mass ratio about the mode.
 * https://www.sciencedirect.com/science/article/pii/0377042790903495
 */
export function hypergeometricRejectionDraw(
  populationSize: number,
  successCount: number,
  sampleSize: number,
): (random: RandomSource) => number {
  const smallerSample = Math.min(sampleSize, populationSize - sampleSize)
  const fewerSuccesses = Math.min(successCount, populationSize - successCount)
  const p = fewerSuccesses / populationSize
  const variance = ((populationSize - smallerSample) / (populationSize - 1)) * smallerSample * p * (1 - p)
  const center = smallerSample * p + 0.5
  const width = 2 * Math.sqrt((2 / Math.E) * (variance + 0.5)) + 3 - 2 * Math.sqrt(3 / Math.E)
  const upper = Math.min(smallerSample, fewerSuccesses)
  const mode = hypergeometricMode(populationSize, fewerSuccesses, smallerSample)
  const logModeMass = logHypergeometricMass(mode, populationSize, fewerSuccesses, smallerSample)

  return (random) => {
    for (;;) {
      const height = openUnitUniform(random)
      const offset = openUnitUniform(random) - 0.5
      const k = Math.floor(center + (width * offset) / height)

      if (k < 0 || k > upper) {
        continue
      }

      const logRatio = logHypergeometricMass(k, populationSize, fewerSuccesses, smallerSample) - logModeMass
      const squeeze = height * (4 - height) - 3

      if (squeeze <= logRatio || (height * (height - logRatio) < 1 && 2 * Math.log(height) <= logRatio)) {
        const successes = fewerSuccesses < successCount ? smallerSample - k : k

        return smallerSample < sampleSize ? successCount - successes : successes
      }
    }
  }
}
