import { logGamma, logGammaOnePlus } from './log-gamma'
import { MIN_NORMAL } from '../binary64'
import { logBinomialParts, stirlingError } from './loader'

/** log(x^a (1 - x)^b / B(a, b)), shared by the incomplete beta and its derivative. */
export function logBetaPrefix(a: number, b: number, x: number): number {
  if ((a + b) * x < MIN_NORMAL) {
    const small = Math.min(a, b)
    const large = Math.max(a, b)
    const logBeta = logGamma(small) + logGammaRatio(large, small)

    return a * Math.log(x) + b * Math.log1p(-x) - logBeta
  }

  return logBinomialParts(a, b, x) + Math.log((a / (a + b)) * b)
}

/** log(Γ(large) / Γ(large + increment)), accurate for large arguments. */
export function logGammaRatio(large: number, increment: number): number {
  if (large < 8) {
    return logGamma(large) - logGamma(large + increment)
  }

  const total = large + increment

  return (
    -increment * Math.log(large) -
    ((total - 0.5) * Math.log1p(increment / large) - increment) +
    (stirlingError(large) - stirlingError(total))
  )
}

function powerSeries(a: number, b: number, x: number): number {
  // Expand (1 - t)^(b - 1), integrate each power on [0, x] and
  // retain the constant term separately so a tiny correction survives.
  let coefficient = (1 - b) * x
  let sum = coefficient / (a + 1)

  for (let n = 2; n <= 128; n += 1) {
    coefficient *= ((n - b) / n) * x
    const term = coefficient / (a + n)

    sum += term

    if (Math.abs(term) <= Number.EPSILON * Math.abs(sum) * 0.5) {
      break
    }
  }

  const logPrefix = a * Math.log(x) - (logGammaOnePlus(a) + logGammaRatio(b, a))

  return logPrefix + Math.log1p(a * sum)
}

function fraction(a: number, b: number, x: number, complement: number): number {
  // DLMF 8.17.22, evaluated by modified Lentz. Writing the first
  // denominator in terms of both tails keeps the difference near the mode.
  let c = 1
  let d = (a * complement - b * x + 1) / (a + 1)
  d = 1 / Math.max(1e-300, d)
  let result = d
  const total = a + b

  for (let m = 1; m <= 16_384; m += 1) {
    const twice = 2 * m
    const first = (m * (b - m) * x) / (a - 1 + twice) / (a + twice)

    c = 1 + first / c
    d = 1 / (1 + first * d)
    result *= c * d

    const second = -(((a + m) * (total + m) * x) / (a + twice)) / (a + twice + 1)

    c = 1 + second / c
    d = 1 / (1 + second * d)
    const ratio = c * d

    result *= ratio

    if (Math.abs(ratio - 1) <= Number.EPSILON) {
      break
    }
  }

  return result
}

function betaTail(a: number, b: number, x: number, upper: boolean): number {
  if (x === 0) {
    return upper ? 1 : 0
  }

  if (x === 1) {
    return upper ? 0 : 1
  }

  if (a === 1) {
    const logUpper = b * Math.log1p(-x)

    return upper ? Math.exp(logUpper) : -Math.expm1(logUpper)
  }

  if (b === 1) {
    const logLower = a * Math.log(x)

    return upper ? -Math.expm1(logLower) : Math.exp(logLower)
  }

  const reflected = x > (a + 1) / (a + b + 2)
  const first = reflected ? b : a
  const second = reflected ? a : b
  const argument = reflected ? 1 - x : x
  const complement = reflected ? x : 1 - x
  const logTail =
    argument <= 0.5 && second * argument <= 0.7
      ? powerSeries(first, second, argument)
      : logBetaPrefix(a, b, x) + Math.log(fraction(first, second, argument, complement) / first)

  return reflected === upper ? Math.exp(logTail) : -Math.expm1(logTail)
}

/**
 * Regularized lower incomplete beta I_x(a, b). Power series and continued
 * fraction evaluation using the symmetry relation between the two tails.
 * https://dlmf.nist.gov/8.17
 */
export function regularizedBetaLower(a: number, b: number, x: number): number {
  return betaTail(a, b, x, false)
}

/** Regularized upper incomplete beta, evaluating the small upper tail directly. */
export function regularizedBetaUpper(a: number, b: number, x: number): number {
  return betaTail(a, b, x, true)
}
