import {
  assertPairedSamples,
  assertProbabilityArgument,
  assertSample,
  resolveCorrection,
  type NumericSample,
} from './internal/sample'
import { DistributionInvalidInputError } from './errors'
import { safeString } from 'knotkit/errors'

export type { NumericSample } from './internal/sample'

/** Options for sample moments that divide by `length - degreesOfFreedomCorrection`. */
export interface SampleMomentOptions {
  /** Subtracted from the sample length in the divisor. Defaults to `1`; use `0` for the population form. */
  readonly degreesOfFreedomCorrection?: number
}

/** Equal-width bins over the sample's range. */
export interface HistogramBinsOptions {
  readonly bins: number
}

/** Explicit, strictly increasing bin edges. */
export interface HistogramEdgesOptions {
  readonly edges: readonly number[]
}

/** How `histogram` places its bins. */
export type HistogramOptions = HistogramBinsOptions | HistogramEdgesOptions

/** Counts per bin and the `counts.length + 1` edges that bound them. */
export interface Histogram {
  readonly counts: readonly number[]
  readonly edges: readonly number[]
}

/** Welford's one-pass running mean and sum of squared deviations. */
function welford(values: NumericSample): {
  readonly mean: number
  readonly sumOfSquares: number
} {
  let mean = 0
  let sumOfSquares = 0

  for (let index = 0; index < values.length; index += 1) {
    const delta = values[index]! - mean

    mean += delta / (index + 1)
    sumOfSquares += delta * (values[index]! - mean)
  }

  return { mean, sumOfSquares }
}

/** Welford's one-pass co-moment of two aligned samples, with each sample's sum of squared deviations. */
function coMoment(
  first: NumericSample,
  second: NumericSample,
): {
  readonly cross: number
  readonly firstSquares: number
  readonly secondSquares: number
} {
  let firstMean = 0
  let secondMean = 0
  let cross = 0
  let firstSquares = 0
  let secondSquares = 0

  for (let index = 0; index < first.length; index += 1) {
    const firstDelta = first[index]! - firstMean
    const secondDelta = second[index]! - secondMean

    firstMean += firstDelta / (index + 1)
    secondMean += secondDelta / (index + 1)
    cross += firstDelta * (second[index]! - secondMean)
    firstSquares += firstDelta * (first[index]! - firstMean)
    secondSquares += secondDelta * (second[index]! - secondMean)
  }

  return { cross, firstSquares, secondSquares }
}

function sortedCopy(values: NumericSample): Float64Array {
  return Float64Array.from(values).toSorted()
}

function interpolatedQuantile(sorted: Float64Array, probability: number): number {
  const position = (sorted.length - 1) * probability
  const lowerIndex = Math.floor(position)
  const lower = sorted[lowerIndex]!
  const fraction = position - lowerIndex

  if (fraction === 0) {
    return lower
  }

  const upper = sorted[lowerIndex + 1]!
  const span = upper - lower

  return Number.isFinite(span) ? lower + fraction * span : lower * (1 - fraction) + upper * fraction
}

/**
 * Arithmetic mean, computed as a running mean so large values cannot overflow the sum.
 *
 * @throws {DistributionInvalidInputError} `INVALID_SAMPLE` when `values` is empty or holds a non-finite value.
 */
export function sampleMean(values: NumericSample): number {
  assertSample('sampleMean', 'values', values, 1)
  return welford(values).mean
}

/**
 * Variance by Welford's one-pass algorithm. The divisor is `length - degreesOfFreedomCorrection`, so the default `1`
 * is the unbiased sample variance and `0` is the population variance.
 *
 * @throws {DistributionInvalidInputError} `INVALID_PARAMETER` when the correction is not a nonnegative integer;
 * `INVALID_SAMPLE` when `values` holds a non-finite value or no more than `degreesOfFreedomCorrection` values.
 */
export function sampleVariance(values: NumericSample, options?: SampleMomentOptions): number {
  assertSample('sampleVariance', 'values', values, 1)
  const correction = resolveCorrection('sampleVariance', options?.degreesOfFreedomCorrection, values.length)

  return welford(values).sumOfSquares / (values.length - correction)
}

/**
 * Exact median of a copy of `values`: the middle value, or the mean of the two middle values. The input is not
 * mutated.
 *
 * @throws {DistributionInvalidInputError} `INVALID_SAMPLE` when `values` is empty or holds a non-finite value.
 */
export function median(values: NumericSample): number {
  assertSample('median', 'values', values, 1)
  return interpolatedQuantile(sortedCopy(values), 0.5)
}

/**
 * Quantile by linear interpolation between order statistics (Hyndman and Fan type 7, the default of NumPy, SciPy,
 * and R). The input is not mutated.
 *
 * @throws {DistributionInvalidInputError} `INVALID_SAMPLE` when `values` is empty or holds a non-finite value;
 * `INVALID_PROBABILITY` when `probability` is outside [0, 1].
 */
export function sampleQuantile(values: NumericSample, probability: number): number {
  assertSample('sampleQuantile', 'values', values, 1)
  assertProbabilityArgument('sampleQuantile', probability)
  return interpolatedQuantile(sortedCopy(values), probability)
}

function histogramEdges(operation: string, sorted: Float64Array, options: HistogramOptions): readonly number[] {
  if ('edges' in options) {
    const edges = Array.from(options.edges)

    let valid = edges.length >= 2

    for (let index = 0; index < edges.length; index += 1) {
      valid = valid && Number.isFinite(edges[index]) && (index === 0 || edges[index]! > edges[index - 1]!)
    }

    if (!valid) {
      throw new DistributionInvalidInputError(
        'INVALID_PARAMETER',
        `${operation}: edges must hold at least 2 finite, strictly increasing numbers, received ${safeString(options.edges)}`,
      )
    }

    return edges
  }

  const { bins } = options

  if (!Number.isSafeInteger(bins) || bins < 1) {
    throw new DistributionInvalidInputError(
      'INVALID_PARAMETER',
      `${operation}: bins must be a positive integer, received ${safeString(bins)}`,
    )
  }

  let low = sorted[0]!
  let high = sorted[sorted.length - 1]!

  if (low === high) {
    low -= 0.5
    high += 0.5
  }

  const edges: number[] = []

  for (let index = 0; index <= bins; index += 1) {
    const fraction = index / bins

    edges.push(index === 0 ? low : index === bins ? high : low * (1 - fraction) + high * fraction)
  }

  return edges
}

/**
 * Histogram with NumPy's `np.histogram` semantics: bin `i` is `[edges[i], edges[i + 1])` and the last bin is closed on
 * both ends. `{ bins }` spans the sample's range with equal-width bins, widened by 0.5 on each side when the sample is
 * constant. `{ edges }` uses the supplied edges, and values outside them are not counted. The input is not mutated.
 *
 * @throws {DistributionInvalidInputError} `INVALID_SAMPLE` when `values` is empty or holds a non-finite value;
 * `INVALID_PARAMETER` when `bins` is not a positive integer or `edges` are not at least 2 finite, strictly increasing
 * numbers.
 */
export function histogram(values: NumericSample, options: HistogramOptions): Histogram {
  assertSample('histogram', 'values', values, 1)
  const edges = histogramEdges('histogram', sortedCopy(values), options)
  const counts = Array.from({ length: edges.length - 1 }, () => 0)
  const first = edges[0]!
  const last = edges[edges.length - 1]!

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]!

    if (value < first || value > last) {
      continue
    }

    let low = 0
    let high = counts.length

    while (high - low > 1) {
      const middle = (low + high) >>> 1

      if (edges[middle]! <= value) {
        low = middle
      } else {
        high = middle
      }
    }

    counts[low]! += 1
  }

  return { counts, edges }
}

/**
 * Covariance by Welford's one-pass co-moment update. The divisor is `length - degreesOfFreedomCorrection`; the default
 * `1` is the unbiased sample covariance.
 *
 * @throws {DistributionInvalidInputError} `INVALID_PARAMETER` when the correction is not a nonnegative integer;
 * `INVALID_SAMPLE` when the lengths differ, a value is non-finite, or the length does not exceed the correction.
 */
export function covariance(first: NumericSample, second: NumericSample, options?: SampleMomentOptions): number {
  assertPairedSamples('covariance', first, second, 1)
  const correction = resolveCorrection('covariance', options?.degreesOfFreedomCorrection, first.length)

  return coMoment(first, second).cross / (first.length - correction)
}

/**
 * Pearson product-moment correlation coefficient, clamped to [-1, 1] against floating-point overshoot.
 *
 * @throws {DistributionInvalidInputError} `INVALID_SAMPLE` when the lengths differ, a sample holds fewer than 2
 * values, or a value is non-finite; `ZERO_VARIANCE` when either sample is constant.
 */
export function pearsonCorrelation(first: NumericSample, second: NumericSample): number {
  assertPairedSamples('pearsonCorrelation', first, second, 2)
  const { cross, firstSquares, secondSquares } = coMoment(first, second)

  if (firstSquares === 0 || secondSquares === 0) {
    throw new DistributionInvalidInputError(
      'ZERO_VARIANCE',
      `pearsonCorrelation: ${firstSquares === 0 ? 'first' : 'second'} sample has zero variance`,
    )
  }

  return Math.min(1, Math.max(-1, cross / (Math.sqrt(firstSquares) * Math.sqrt(secondSquares))))
}
