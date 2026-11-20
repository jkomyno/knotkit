import type { RandomSource } from 'knotkit/prng'
import type { Probability } from './probability'

/** The endpoints of a distribution's support. An unbounded end is infinite. */
export interface DistributionSupport {
  readonly lowerBound: number
  readonly upperBound: number
}

/** The shared operations of discrete and continuous distributions. */
export interface CumulativeDistribution<K extends string = string, P extends object = object> {
  /** The serializable name of the family. */
  readonly kind: K
  /** The captured input parameters. */
  readonly parameters: Readonly<P>
  /** The closed bounds of the represented outcomes. */
  readonly support: DistributionSupport
  /**
   * The probability of an outcome at or below `x`.
   * @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT` when `x` is `NaN` or not a number.
   */
  readonly cumulativeProbability: (x: number) => Probability
  /**
   * The probability of an outcome strictly above `x`.
   * @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT` when `x` is `NaN` or not a number.
   */
  readonly survivalProbability: (x: number) => Probability
  /**
   * The first support value whose cumulative probability reaches `p`. At 0 and 1, returns the support endpoints.
   * @throws {DistributionInvalidInputError} With `INVALID_PROBABILITY` when `p` is outside [0, 1] or is `NaN`.
   */
  readonly quantile: (p: Probability) => number
  /**
   * Draw one value from the supplied source. There is no state between draws besides the caller's source.
   * The same seed replays on the same engine build and platform. One differing comparison or rounding on another
   * engine can change that draw and every later one, including how many words a rejection sampler consumes.
   * @throws {PrngInvalidInputError} With `INVALID_SOURCE_VALUE` for an invalid value from the source.
   */
  readonly draw: (random: RandomSource) => number
}

/** A distribution assigning probability masses to individual outcomes. */
export interface DiscreteDistribution<
  K extends string = string,
  P extends object = object,
> extends CumulativeDistribution<K, P> {
  /**
   * The probability of the outcome `x`, or 0 if `x` is absent from the support.
   * @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT` when `x` is `NaN` or not a number.
   */
  readonly probability: (x: number) => Probability
  /**
   * The natural logarithm of the probability of `x`, with `-Infinity` for zero mass.
   * @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT` when `x` is `NaN` or not a number.
   */
  readonly logProbability: (x: number) => number
}

/** A distribution with a density over an interval. */
export interface ContinuousDistribution<
  K extends string = string,
  P extends object = object,
> extends CumulativeDistribution<K, P> {
  /**
   * The density at `x`, with zero outside the support and the interior limit at a finite endpoint.
   * @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT` when `x` is `NaN` or not a number.
   */
  readonly density: (x: number) => number
  /**
   * The natural logarithm of the density at `x`, with `-Infinity` for zero density.
   * @throws {DistributionInvalidInputError} With `INVALID_ARGUMENT` when `x` is `NaN` or not a number.
   */
  readonly logDensity: (x: number) => number
}

/** The moment operations provided by named distributions and probability tables. */
export interface DistributionMoments {
  /** The expected value. */
  readonly mean: number
  /** The expected squared deviation from the mean. */
  readonly variance: number
  /**
   * The expected value of the outcome raised to `order`. The zeroth moment is 1.
   * @throws {DistributionInvalidInputError} With `INVALID_MOMENT_ORDER` outside the supported integer orders.
   */
  readonly rawMoment: (order: number) => number
}
