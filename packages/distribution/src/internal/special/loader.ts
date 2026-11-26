import { logGammaOnePlus } from './log-gamma'
import { polynomial } from './polynomial'

/** ln √(2π), the standard normal's log normalization constant, correctly rounded. */
export const LOG_SQRT_TWO_PI = 0.9189385332046728

// Bernoulli-number terms of the Stirling series through x^-17.
const STIRLING_COEFFICIENTS = [
  1 / 12,
  -1 / 360,
  1 / 1260,
  -1 / 1680,
  1 / 1188,
  -691 / 360360,
  1 / 156,
  -3617 / 122400,
  43867 / 244188,
]

// Exact Stirling errors (rounded from high precision) at x = 0.5, 1, ..., 7.5.
const HALF_INTEGER_ERRORS = [
  0.15342640972002736, 0.08106146679532726, 0.05481412105191765, 0.0413406959554093, 0.03316287351993629,
  0.02767792568499834, 0.023746163656297496, 0.020790672103765093, 0.018488450532673187, 0.016644691189821193,
  0.015134973221917378, 0.013876128823070748, 0.012810465242920227, 0.01189670994589177, 0.011104559758206917,
]

/**
 * The error of Stirling's leading approximation to log Γ(x + 1).
 * Catherine Loader, Fast and Accurate Computation of Binomial Probabilities.
 * https://www.r-project.org/doc/reports/CLoader-dbinom-2002.pdf
 */
export function stirlingError(x: number): number {
  if (x === 0) {
    return 0
  }

  if (x < 8 && Number.isInteger(2 * x)) {
    return HALF_INTEGER_ERRORS[2 * x - 1]
  }

  if (x < 1) {
    return logGammaOnePlus(x) + x - ((x + 0.5) * Math.log(x) + LOG_SQRT_TWO_PI)
  }

  let shifted = x
  let correction = 0

  while (shifted < 8) {
    // Reduce (x + 1/2) log(1 + 1/x) - 1 by the odd logarithm series.
    const reciprocal = 1 / (2 * shifted + 1)
    const square = reciprocal * reciprocal

    let term = square

    for (let k = 3; k < 39; k += 2) {
      correction += term / k
      term *= square
    }

    shifted += 1
  }

  const inverse = 1 / shifted

  return correction + inverse * polynomial(STIRLING_COEFFICIENTS, inverse * inverse)
}

/**
 * Loader's deviance part, x log(x / mean) + mean - x. The odd series
 * prevents cancellation when x is close to the mean.
 * https://www.r-project.org/doc/reports/CLoader-dbinom-2002.pdf
 */
export function deviancePart(x: number, mean: number): number {
  if (x === 0) {
    return mean
  }

  const difference = x - mean

  if (Math.abs(difference) >= 0.1 * (x + mean)) {
    const ratio = x / mean
    const logarithm = ratio > 0 && Number.isFinite(ratio) ? Math.log(ratio) : Math.log(x) - Math.log(mean)

    return x * logarithm - difference
  }

  const v = difference / (x + mean)

  let result = difference * v
  let term = 2 * x * v
  const square = v * v

  for (let k = 3; k <= 21; k += 2) {
    term *= square
    result += term / k
  }

  return result
}

// Dekker splitting recovers the low part of a product for the bounded family parameters.
function productError(a: number, b: number, product: number): number {
  const splitter = 2 ** 27 + 1
  const aSplit = a * splitter
  const bSplit = b * splitter
  const aHigh = aSplit - (aSplit - a)
  const bHigh = bSplit - (bSplit - b)
  const aLow = a - aHigh
  const bLow = b - bHigh

  return aHigh * bHigh - product + aHigh * bLow + aLow * bHigh + aLow * bLow
}

function compensatedDeviance(x: number, mean: number, meanError: number): number {
  if (mean === 0) {
    return deviancePart(x, mean)
  }

  return deviancePart(x, mean) + (meanError - x * Math.log1p(meanError / mean))
}

/** Natural log Poisson mass, extended to positive real counts for the gamma density prefix. */
export function logPoissonMass(k: number, mean: number): number {
  if (k === 0) {
    return -mean
  }

  if (mean === 0 || mean === Infinity || k === Infinity) {
    return -Infinity
  }

  return -stirlingError(k) - deviancePart(k, mean) - (LOG_SQRT_TWO_PI + 0.5 * Math.log(k))
}

/** Loader's binomial saddle point formula for positive real counts of the two outcomes. */
export function logBinomialParts(k: number, complement: number, probability: number): number {
  const n = k + complement
  const totalError = k >= complement ? complement - (n - k) : k - (n - complement)
  const complementProbability = 1 - probability
  const probabilityError = 1 - complementProbability - probability
  const mean = n * probability
  const complementMean = n * complementProbability
  const meanError = productError(n, probability, mean) + totalError * probability
  const complementError =
    productError(n, complementProbability, complementMean) + (totalError * complementProbability + n * probabilityError)
  const error = stirlingError(n) - stirlingError(k) - stirlingError(complement)
  const deviance =
    compensatedDeviance(k, mean, meanError) + compensatedDeviance(complement, complementMean, complementError)

  return error - deviance - (LOG_SQRT_TWO_PI + 0.5 * Math.log((k / n) * complement))
}

/** Natural log binomial mass for counts in the support, including point masses. */
export function logBinomialMass(k: number, n: number, probability: number): number {
  if (k === 0) {
    return n === 0 ? 0 : n * Math.log1p(-probability)
  }

  if (k === n) {
    return n * Math.log(probability)
  }

  if (probability === 0 || probability === 1) {
    return -Infinity
  }

  return logBinomialParts(k, n - k, probability)
}

/**
 * Natural log hypergeometric mass at a supported count. Conditioning two
 * independent binomials on their total cancels the common success probability.
 * https://www.r-project.org/doc/reports/CLoader-dbinom-2002.pdf
 */
export function logHypergeometricMass(k: number, population: number, successes: number, sample: number): number {
  if (sample === 0 || sample === population || successes === 0 || successes === population) {
    return 0
  }

  const useComplement = sample > population / 2
  const draws = useComplement ? population - sample : sample
  const hits = useComplement ? successes - k : k
  const probability = draws / population

  return (
    logBinomialMass(hits, successes, probability) +
    logBinomialMass(draws - hits, population - successes, probability) -
    logBinomialMass(draws, population, probability)
  )
}
