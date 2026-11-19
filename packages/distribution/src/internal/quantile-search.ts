import { DistributionInvalidInputError } from '../errors'
import type { Probability } from '../probability'
import { assertEvaluationPoint } from './validation'

type Evaluate = (x: number) => number

function notBracketed(probability: Probability): DistributionInvalidInputError {
  return new DistributionInvalidInputError(
    'QUANTILE_NOT_BRACKETED',
    `the cumulative probability did not bracket ${probability} on the support`,
  )
}

/** Find the first integer whose public cumulative probability is at least the original probability. */
export function discreteQuantile(
  probability: Probability,
  lowerBound: number,
  upperBound: number,
  cumulativeProbability: Evaluate,
  estimate: number = lowerBound,
): number {
  assertEvaluationPoint(probability)
  if (probability === 0) {
    return lowerBound
  }
  if (probability === 1) {
    return upperBound
  }

  let lower = lowerBound - 1
  let upper = Math.min(upperBound, Number.MAX_SAFE_INTEGER)
  const candidate = Math.max(lowerBound, Math.min(upper, Math.floor(estimate)))
  if (cumulativeProbability(candidate) >= probability) {
    upper = candidate
  } else {
    lower = candidate
    if (!Number.isFinite(upperBound)) {
      let step = 1
      while (lower < upper) {
        const next = Math.min(upper, candidate + step)
        if (cumulativeProbability(next) >= probability) {
          upper = next
          break
        }
        lower = next
        step *= 2
      }
    }
  }

  if (lower === upper) {
    throw notBracketed(probability)
  }
  while (lower + 1 < upper) {
    const middle = lower + Math.floor((upper - lower) / 2)
    if (cumulativeProbability(middle) >= probability) {
      upper = middle
    } else {
      lower = middle
    }
  }
  return upper
}

function midpoint(lower: number, upper: number): number {
  const width = upper - lower
  return Number.isFinite(width) ? lower + width * 0.5 : lower * 0.5 + upper * 0.5
}

/**
 * Find the left edge of the crossing by safeguarded Halley or Newton steps and bisection.
 * The bracket never depends on the density, so a flat region or a jump is safe.
 */
export function continuousQuantile(
  probability: Probability,
  lowerBound: number,
  upperBound: number,
  cumulativeProbability: Evaluate,
  density: Evaluate,
  estimate?: number,
  survivalProbability?: Evaluate,
  logDensityDerivative?: Evaluate,
): number {
  assertEvaluationPoint(probability)
  if (probability === 0) {
    return lowerBound
  }
  if (probability === 1) {
    return upperBound
  }

  const residual =
    probability > 0.5 && survivalProbability !== undefined
      ? (x: number) => 1 - probability - survivalProbability(x)
      : (x: number) => cumulativeProbability(x) - probability

  let lower = lowerBound
  let upper = upperBound
  if (Number.isFinite(lower) && residual(lower) >= 0) {
    return lower
  }

  const initial = Number.isFinite(lower) && Number.isFinite(upper) ? midpoint(lower, upper) : 0
  const origin = Math.max(
    lower,
    Math.min(upper, estimate !== undefined && Number.isFinite(estimate) ? estimate : initial),
  )

  // Search only the unbounded end that could still contain the crossing.
  if (residual(origin) >= 0) {
    upper = origin
    if (lower === -Infinity) {
      let step = Math.max(1, Math.abs(origin))
      lower = Math.max(-Number.MAX_VALUE, origin - step)
      while (residual(lower) >= 0 && lower > -Number.MAX_VALUE) {
        upper = lower
        step *= 2
        lower = Math.max(-Number.MAX_VALUE, origin - step)
      }
    }
  } else {
    lower = origin
    if (upper === Infinity) {
      let step = Math.max(1, Math.abs(origin))
      upper = Math.min(Number.MAX_VALUE, origin + step)
      while (residual(upper) < 0 && upper < Number.MAX_VALUE) {
        lower = upper
        step *= 2
        upper = Math.min(Number.MAX_VALUE, origin + step)
      }
    }
  }
  if (residual(lower) >= 0 || residual(upper) < 0) {
    throw notBracketed(probability)
  }

  let point = midpoint(lower, upper)
  // The first 32 iterations can take derivative steps; subsequent bisections
  // cover the full binary64 exponent range even from a maximal bracket.
  for (let i = 0; i < 2200 && lower < point && point < upper; i += 1) {
    const difference = residual(point)
    if (difference < 0) {
      lower = point
    } else {
      upper = point
    }

    const middle = midpoint(lower, upper)
    if (i < 32 && difference !== 0) {
      const step = difference / density(point)
      const correction = logDensityDerivative === undefined ? 1 : 1 - 0.5 * step * logDensityDerivative(point)
      const next = point - step / correction
      if (correction > 0 && lower < next && next < upper) {
        point = next
        continue
      }
    }
    point = middle
  }
  return upper
}
