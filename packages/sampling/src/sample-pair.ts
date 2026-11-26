import { type RandomSource, uniformInt } from 'knotkit/prng'
import { assertPairRange, validateConstrainedPair } from './internal/validation'
import { sampleIndices } from './sample-indices'

/** Bounds and inclusive gap limits for {@link sampleConstrainedPair}. */
export interface ConstrainedPairOptions {
  readonly lowerBound: number
  readonly upperExclusive: number
  readonly minimumGap: number
  readonly maximumGap: number
}

/**
 * Sample an ascending pair of distinct integers in `[lowerBound, upperExclusive)`.
 *
 * Runs in O(1) time and auxiliary space and does not mutate its inputs.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_RANGE` when the bounds
 * are not safe integers spanning between 2 and 2^32 values.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function samplePair(
  random: RandomSource,
  lowerBound: number,
  upperExclusive: number,
): readonly [number, number] {
  const width = assertPairRange(lowerBound, upperExclusive)
  const [left, right] = sampleIndices(random, width, 2)

  return [lowerBound + left, lowerBound + right]
}

function countPairsThroughGap(width: number, minimumGap: number, gap: number): number {
  const gapCount = gap - minimumGap + 1

  return (gapCount * (2 * width - minimumGap - gap)) / 2
}

/**
 * Sample uniformly from ascending integer pairs whose gap is in the inclusive
 * interval `[minimumGap, maximumGap]`.
 *
 * Valid pairs are ranked by increasing gap and then increasing first index.
 * Rank lookup takes O(log(maximumGap - minimumGap + 1)) time and O(1)
 * auxiliary space. The options object is not mutated.
 *
 * @throws {SamplingInvalidInputError} With code `INVALID_RANGE` when bounds do
 * not describe a supported range or the range contains more than 2^32 valid
 * pairs, or `INVALID_GAP` when the gap interval is invalid for the range.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
 * random source returns a value outside `[0, 1)`.
 */
export function sampleConstrainedPair(
  random: RandomSource,
  options: ConstrainedPairOptions,
): readonly [number, number] {
  const { lowerBound, width, minimumGap, maximumGap, pairCount } = validateConstrainedPair(options)
  const rank = uniformInt(random, pairCount)

  let low = minimumGap
  let high = maximumGap

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2)

    if (rank < countPairsThroughGap(width, minimumGap, middle)) {
      high = middle
    } else {
      low = middle + 1
    }
  }

  const gap = low
  const earlierPairCount = gap === minimumGap ? 0 : countPairsThroughGap(width, minimumGap, gap - 1)
  const left = lowerBound + rank - earlierPairCount

  return [left, left + gap]
}
