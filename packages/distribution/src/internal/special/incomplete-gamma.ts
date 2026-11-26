import { erfc } from './error-function'
import { logGammaOnePlus } from './log-gamma'
import { logPoissonMass } from './loader'

/** log(x^shape exp(-x) / Γ(shape)), the common prefix of the regularized gamma functions. */
export function logGammaPrefix(shape: number, x: number): number {
  if (shape < 1) {
    return shape * Math.log(x) - x - logGammaOnePlus(shape) + Math.log(shape)
  }

  return logPoissonMass(shape, x) + Math.log(shape)
}

function lowerSeries(shape: number, x: number): number {
  let term = 1
  let sum = 1

  // With x <= shape + 1 and shape <= 100,000, the terms fall below
  // binary64 precision well before 16,384 terms, including at the mean.
  for (let k = 1; k <= 16_384; k += 1) {
    term *= x / (shape + k)
    sum += term

    if (term <= Number.EPSILON * sum * 0.5) {
      break
    }
  }

  if (shape < 1) {
    return Math.exp(shape * Math.log(x) - x - logGammaOnePlus(shape) + Math.log(sum))
  }

  return Math.exp(logPoissonMass(shape, x) + Math.log(sum))
}

function smallShapeUpper(shape: number, x: number): number {
  // Expand the integrand exp(-t), integrate each power on [0, x], then
  // complement the constant term with expm1 rather than subtracting two near-ones.
  let coefficient = -x
  let sum = coefficient / (shape + 1)

  for (let k = 2; k < 32; k += 1) {
    coefficient *= -x / k
    const term = coefficient / (shape + k)

    sum += term

    if (Math.abs(term) <= Number.EPSILON * Math.abs(sum) * 0.5) {
      break
    }
  }

  const logConstant = shape * Math.log(x) - logGammaOnePlus(shape)

  return -Math.expm1(logConstant) - Math.exp(logConstant) * shape * sum
}

function upperFraction(shape: number, x: number): number {
  // Legendre's continued fraction evaluated by modified Lentz. Rescale
  // numerator and denominator so a large x never squares a large term.
  let denominator = (x - shape + 1) / x
  let c = 1e300
  let d = 1 / denominator
  let fraction = d

  for (let k = 1; k <= 16_384; k += 1) {
    const numerator = (k / x) * ((shape - k) / x)

    denominator += 2 / x
    c = denominator + numerator / c
    d = 1 / (denominator + numerator * d)
    const ratio = c * d

    fraction *= ratio

    if (Math.abs(ratio - 1) <= Number.EPSILON) {
      break
    }
  }

  return Math.exp(logGammaPrefix(shape, x) + (Math.log(fraction) - Math.log(x)))
}

function finiteUpperSum(shape: number, x: number): number {
  const integerShape = Number.isInteger(shape)

  let sum = integerShape ? Math.exp(-x) : erfc(Math.sqrt(x))
  let term = integerShape ? x * sum : Math.exp(0.5 * Math.log(x) - x - logGammaOnePlus(0.5))

  for (let k = integerShape ? 1 : 0.5; k < shape; k += 1) {
    sum += term
    term *= x / (k + 1)
  }

  return sum
}

function useUpperFraction(shape: number, x: number): boolean {
  return x >= shape + 1 || (shape < 1 && x >= 1)
}

/**
 * Regularized lower incomplete gamma P(shape, x). Series and Legendre
 * continued fraction from the NIST DLMF, §§8.7 and 8.9.
 * https://dlmf.nist.gov/8.7
 * https://dlmf.nist.gov/8.9
 */
export function regularizedGammaLower(shape: number, x: number): number {
  if (x === 0) {
    return 0
  }

  if (x === Infinity) {
    return 1
  }

  if (shape === 1) {
    return -Math.expm1(-x)
  }

  return useUpperFraction(shape, x) ? 1 - regularizedGammaUpper(shape, x) : lowerSeries(shape, x)
}

/** Regularized upper incomplete gamma Q(shape, x). */
export function regularizedGammaUpper(shape: number, x: number): number {
  if (x === 0) {
    return 1
  }

  if (x === Infinity) {
    return 0
  }

  if (shape === 1) {
    return Math.exp(-x)
  }

  if (shape < 0.25 && x < 1) {
    return smallShapeUpper(shape, x)
  }

  if (x >= shape && x < 500 && shape < 30 && Number.isInteger(2 * shape)) {
    return finiteUpperSum(shape, x)
  }

  return useUpperFraction(shape, x) ? upperFraction(shape, x) : 1 - lowerSeries(shape, x)
}
