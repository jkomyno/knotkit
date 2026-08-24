import { SamplingInvalidInputError } from '../errors'

export const UINT32_RANGE = 0x1_0000_0000
const MAX_ARRAY_LENGTH = 0xffff_ffff

function isSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value)
}

export function assertPopulationSize(populationSize: number): void {
  if (!isSafeInteger(populationSize) || populationSize < 0 || populationSize > UINT32_RANGE) {
    throw new SamplingInvalidInputError(
      'INVALID_POPULATION_SIZE',
      'populationSize must be a safe integer between 0 and 2^32',
    )
  }
}

export function assertSampleSize(sampleSize: number, populationSize: number): void {
  if (!isSafeInteger(sampleSize) || sampleSize < 0 || sampleSize > populationSize || sampleSize > MAX_ARRAY_LENGTH) {
    throw new SamplingInvalidInputError(
      'INVALID_SAMPLE_SIZE',
      'sampleSize must be a non-negative safe integer no larger than the population or an array length',
    )
  }
}

export function assertPairRange(lowerBound: number, upperExclusive: number): number {
  const width = upperExclusive - lowerBound

  if (
    !isSafeInteger(lowerBound) ||
    !isSafeInteger(upperExclusive) ||
    !isSafeInteger(width) ||
    width < 2 ||
    width > UINT32_RANGE
  ) {
    throw new SamplingInvalidInputError(
      'INVALID_RANGE',
      'pair bounds must be safe integers spanning between 2 and 2^32 values',
    )
  }

  return width
}

export interface ValidatedConstrainedPair {
  readonly lowerBound: number
  readonly width: number
  readonly minimumGap: number
  readonly maximumGap: number
  readonly pairCount: number
}

interface ConstrainedPairInput {
  readonly lowerBound: number
  readonly upperExclusive: number
  readonly minimumGap: number
  readonly maximumGap: number
}

function countPairs(width: bigint, minimumGap: bigint, maximumGap: bigint): bigint {
  const gapCount = maximumGap - minimumGap + 1n
  return (gapCount * (2n * width - minimumGap - maximumGap)) / 2n
}

export function validateConstrainedPair(options: ConstrainedPairInput): ValidatedConstrainedPair {
  if (options === null || typeof options !== 'object') {
    throw new SamplingInvalidInputError('INVALID_RANGE', 'constrained pair options must be an object')
  }

  const { lowerBound, upperExclusive, minimumGap, maximumGap } = options
  const width = assertPairRange(lowerBound, upperExclusive)

  if (
    !isSafeInteger(minimumGap) ||
    !isSafeInteger(maximumGap) ||
    minimumGap < 1 ||
    maximumGap < minimumGap ||
    maximumGap >= width
  ) {
    throw new SamplingInvalidInputError(
      'INVALID_GAP',
      'gaps must be safe integers with 1 <= minimumGap <= maximumGap < range width',
    )
  }

  const exactPairCount = countPairs(BigInt(width), BigInt(minimumGap), BigInt(maximumGap))

  if (exactPairCount > BigInt(UINT32_RANGE)) {
    throw new SamplingInvalidInputError(
      'INVALID_RANGE',
      'the constrained range must contain no more than 2^32 valid pairs',
    )
  }

  return {
    lowerBound,
    width,
    minimumGap,
    maximumGap,
    pairCount: Number(exactPairCount),
  }
}

export interface WeightSummary {
  readonly maximumWeight: number
  readonly positiveCount: number
}

export function validateWeights(weights: readonly number[]): WeightSummary {
  let maximumWeight = 0
  let positiveCount = 0

  for (let index = 0; index < weights.length; index += 1) {
    const weight = weights[index] ?? Number.NaN

    if (!Number.isFinite(weight) || weight < 0) {
      throw new SamplingInvalidInputError(
        'INVALID_WEIGHT',
        `weight at index ${index} must be a finite non-negative number`,
      )
    }

    if (weight > 0) {
      maximumWeight = Math.max(maximumWeight, weight)
      positiveCount += 1
    }
  }

  return { maximumWeight, positiveCount }
}

export function assertPositiveWeightDomain(weights: readonly number[], summary: WeightSummary): void {
  if (weights.length === 0 || summary.positiveCount === 0) {
    throw new SamplingInvalidInputError('ZERO_TOTAL_WEIGHT', 'weights must contain at least one positive value')
  }
}

export function assertWeightedSampleSize(sampleSize: number, weightsLength: number, positiveCount: number): void {
  if (!isSafeInteger(sampleSize) || sampleSize < 0 || sampleSize > weightsLength) {
    throw new SamplingInvalidInputError(
      'INVALID_SAMPLE_SIZE',
      'sampleSize must be a non-negative safe integer no larger than weights.length',
    )
  }

  if (sampleSize > positiveCount) {
    throw new SamplingInvalidInputError(
      'INSUFFICIENT_POSITIVE_WEIGHT',
      'sampleSize must not exceed the number of positive weights',
    )
  }
}
