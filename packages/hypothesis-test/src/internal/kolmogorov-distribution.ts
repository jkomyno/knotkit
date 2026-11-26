import type { Probability } from 'knotkit/distribution'
import type { HypothesisTestAlternative, HypothesisTestMethod } from '../hypothesis-test-result'
import { clampPValue } from './validation'

/** ln √(2π), correctly rounded. */
export const LOG_SQRT_TWO_PI = 0.9189385332046728

const ONE_SAMPLE_EXACT_SIZE_LIMIT = 100
const TWO_SAMPLE_EXACT_PAIR_LIMIT = 10_000

/*
 * The finite-sample matrix is evaluated in fixed point to preserve the
 * complement when its cumulative probability is close to one. The exact
 * method is only used below ONE_SAMPLE_EXACT_SIZE_LIMIT, so both matrix
 * dimension and exponent are bounded. The input statistic is representable
 * at this scale.
 */
const FRACTION_BITS = 128n
const ONE = 1n << FRACTION_BITS

function powers(base: bigint, count: number): bigint[] {
  const values = [ONE]

  for (let exponent = 1; exponent <= count; exponent += 1) {
    values[exponent] = (values[exponent - 1] * base) >> FRACTION_BITS
  }

  return values
}

function multiplyRow(row: bigint[], matrix: bigint[][]): bigint[] {
  const product = Array<bigint>(row.length).fill(0n)

  for (let i = 0; i < row.length; i += 1) {
    const weight = row[i]

    if (weight === 0n) {
      continue
    }

    const right = matrix[i]

    for (let j = 0; j < row.length; j += 1) {
      product[j] += weight * right[j]
    }
  }

  for (let i = 0; i < product.length; i += 1) {
    product[i] >>= FRACTION_BITS
  }

  return product
}

/** Marsaglia, Tsang, and Wang (2003), https://doi.org/10.18637/jss.v008.i18 */
function twoSidedExactSurvival(n: number, statistic: number): number {
  if (2 * n * statistic <= 1) {
    return 1
  }

  const scaledStatistic = BigInt(statistic * Number(ONE)) * BigInt(n)
  const cutoff = Number(scaledStatistic >> FRACTION_BITS) + 1
  const width = 2 * cutoff - 1
  const h = BigInt(cutoff) * ONE - scaledStatistic
  const hPower = powers(h, width)
  const cornerPower = h * 2n > ONE ? powers(h * 2n - ONE, width)[width] : 0n
  const factorial = [1n]

  for (let i = 1; i <= n; i += 1) {
    factorial[i] = BigInt(i) * factorial[i - 1]
  }

  const matrix = Array.from({ length: width }, (_row, row) =>
    Array.from({ length: width }, (_column, column) => {
      const degree = row - column + 1

      if (degree < 0) {
        return 0n
      }

      let numerator = ONE

      if (column === 0) {
        numerator -= hPower[degree]
      }

      if (row === width - 1) {
        numerator -= hPower[degree]

        if (column === 0) {
          numerator += cornerPower
        }
      }

      return numerator / factorial[degree]
    }),
  )
  const target = cutoff - 1

  let row = Array<bigint>(width).fill(0n)
  row[target] = ONE
  let factor = matrix
  let exponent = n

  while (exponent > 0) {
    if (exponent % 2 === 1) {
      row = multiplyRow(row, factor)
    }

    exponent = Math.floor(exponent / 2)

    if (exponent > 0) {
      factor = factor.map((value) => multiplyRow(value, factor))
    }
  }

  const denominator = BigInt(n) ** BigInt(n) * ONE

  return Number(denominator - factorial[n] * row[target]) / Number(denominator)
}

/** Birnbaum and Tingey (1951), https://doi.org/10.1214/aoms/1177729550 */
function oneSidedExactSurvival(n: number, statistic: number): number {
  const logStatistic = Math.log(statistic)

  let sum = Math.exp(n * Math.log1p(-statistic))
  let choices = 1

  for (let j = 1; j < n; j += 1) {
    const upperDistance = (n - j) / n - statistic

    if (upperDistance <= 0) {
      break
    }

    choices = (choices * (n - j + 1)) / j
    const lowerDistance = statistic + j / n

    sum += Math.exp(
      logStatistic + Math.log(choices) + (j - 1) * Math.log(lowerDistance) + (n - j) * Math.log(upperDistance),
    )
  }

  return sum
}

export function selectStatistic(greater: number, less: number, alternative: HypothesisTestAlternative): number {
  if (alternative === 'greater') {
    return greater
  }

  if (alternative === 'less') {
    return less
  }

  return Math.max(greater, less)
}

export function oneSampleExactSurvival(n: number, statistic: number, alternative: HypothesisTestAlternative): number {
  if (statistic >= 1) {
    return 0
  }

  if (alternative !== 'two-sided') {
    return oneSidedExactSurvival(n, statistic)
  }

  if (statistic >= 0.5) {
    // The positive and negative crossings cannot both occur with positive probability.
    return 2 * oneSidedExactSurvival(n, statistic)
  }

  return twoSidedExactSurvival(n, statistic)
}

/**
 * Count paths that reach the scaled distance threshold, using probabilities
 * for the path prefixes. Viehmann (2021), https://doi.org/10.48550/arXiv.2102.08037
 */
export function twoSampleExactSurvival(
  firstSize: number,
  secondSize: number,
  scaledDistance: number,
  alternative: HypothesisTestAlternative,
): number {
  if (scaledDistance === 0) {
    return 1
  }

  const crossings = new Float64Array(secondSize + 1)

  for (let first = 0; first <= firstSize; first += 1) {
    for (let second = 0; second <= secondSize; second += 1) {
      const prefix = first + second

      if (prefix === 0) {
        continue
      }

      const difference = first * secondSize - second * firstSize

      if (selectStatistic(difference, -difference, alternative) >= scaledDistance) {
        crossings[second] = 1
        continue
      }

      const previousSecond = second > 0 ? crossings[second - 1] : 0

      crossings[second] = (first * crossings[second] + second * previousSecond) / prefix
    }
  }

  return crossings[secondSize]
}

/**
 * Kolmogorov's limiting tail. The theta transform keeps the small-statistic
 * branch away from the slowly convergent alternating series.
 * Feller (1948), https://doi.org/10.1214/aoms/1177730243
 */
export function asymptoticSurvival(scaledStatistic: number, alternative: HypothesisTestAlternative): number {
  if (scaledStatistic === 0) {
    return 1
  }

  const logTerm = -2 * scaledStatistic ** 2

  if (alternative !== 'two-sided') {
    return Math.exp(logTerm)
  }

  if (scaledStatistic < 0.82) {
    const exponent = -(Math.PI ** 2) / (8 * scaledStatistic ** 2)
    const logFactor = LOG_SQRT_TWO_PI - Math.log(scaledStatistic)

    let cumulative = Math.exp(exponent + logFactor)

    for (let odd = 3; odd <= 15; odd += 2) {
      const term = Math.exp(odd ** 2 * exponent + logFactor)

      cumulative += term

      if (term <= Number.EPSILON * cumulative) {
        break
      }
    }

    return 1 - cumulative
  }

  let tail = Math.exp(logTerm + Math.LN2)

  for (let k = 2; k <= 15; k += 1) {
    const term = Math.exp(k ** 2 * logTerm + Math.LN2)

    tail += k % 2 === 0 ? -term : term

    if (term <= Number.EPSILON * tail) {
      break
    }
  }

  return tail
}

export interface KolmogorovPValue {
  readonly pValue: Probability
  readonly method: HypothesisTestMethod
}

export function oneSampleKolmogorovPValue(
  n: number,
  statistic: number,
  alternative: HypothesisTestAlternative,
  hasRepeatedValues: boolean,
): KolmogorovPValue {
  if (n < ONE_SAMPLE_EXACT_SIZE_LIMIT && !hasRepeatedValues) {
    return { pValue: clampPValue(oneSampleExactSurvival(n, statistic, alternative)), method: 'exact' }
  }

  return { pValue: clampPValue(asymptoticSurvival(Math.sqrt(n) * statistic, alternative)), method: 'asymptotic' }
}

export function twoSampleKolmogorovPValue(
  firstSize: number,
  secondSize: number,
  scaledDistance: number,
  alternative: HypothesisTestAlternative,
  hasRepeatedValues: boolean,
): KolmogorovPValue {
  const pairCount = firstSize * secondSize

  if (pairCount < TWO_SAMPLE_EXACT_PAIR_LIMIT && !hasRepeatedValues) {
    return {
      pValue: clampPValue(twoSampleExactSurvival(firstSize, secondSize, scaledDistance, alternative)),
      method: 'exact',
    }
  }

  const scaledStatistic = Math.sqrt(pairCount / (firstSize + secondSize)) * (scaledDistance / pairCount)

  return { pValue: clampPValue(asymptoticSurvival(scaledStatistic, alternative)), method: 'asymptotic' }
}
