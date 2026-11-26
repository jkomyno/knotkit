import { SamplingInvalidInputError } from '../errors'

export const UINT32_RANGE = 0x1_0000_0000
const MAX_ARRAY_LENGTH = 0xffff_ffff

export function assertPopulationSize(populationSize: number): void {
  if (!Number.isSafeInteger(populationSize) || populationSize < 0 || populationSize > UINT32_RANGE) {
    throw new SamplingInvalidInputError(
      'INVALID_POPULATION_SIZE',
      'populationSize must be a safe integer between 0 and 2^32',
    )
  }
}

export function assertSampleSize(sampleSize: number, populationSize: number): void {
  if (
    !Number.isSafeInteger(sampleSize) ||
    sampleSize < 0 ||
    sampleSize > populationSize ||
    sampleSize > MAX_ARRAY_LENGTH
  ) {
    throw new SamplingInvalidInputError(
      'INVALID_SAMPLE_SIZE',
      'sampleSize must be a non-negative safe integer no larger than the population or an array length',
    )
  }
}

export function assertCapacity(capacity: number): void {
  if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > MAX_ARRAY_LENGTH) {
    throw new SamplingInvalidInputError('INVALID_CAPACITY', 'capacity must be a safe integer between 0 and 2^32 - 1')
  }
}

// A reservoir sampler draws in `[0, seenCount + 1)`, so the count it may reach
// is the largest bound `uniformInt` accepts. Refusing the next value at
// `UINT32_RANGE` keeps the failure inside this package instead of surfacing an
// `INVALID_BOUND` from `knotkit/prng` about an argument the caller never passed.
export function assertStreamCapacity(seenCount: number): void {
  if (seenCount >= UINT32_RANGE) {
    throw new SamplingInvalidInputError(
      'STREAM_LIMIT_EXCEEDED',
      'a reservoir sampler cannot observe more than 2^32 values',
    )
  }
}

export function assertPairRange(lowerBound: number, upperExclusive: number): number {
  const width = upperExclusive - lowerBound

  if (
    !Number.isSafeInteger(lowerBound) ||
    !Number.isSafeInteger(upperExclusive) ||
    !Number.isSafeInteger(width) ||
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
    !Number.isSafeInteger(minimumGap) ||
    !Number.isSafeInteger(maximumGap) ||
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

export function validateLogWeights(logWeights: readonly number[]): number {
  let finiteCount = 0

  for (let index = 0; index < logWeights.length; index += 1) {
    const logWeight = logWeights[index] ?? Number.NaN

    if (!Number.isFinite(logWeight) && logWeight !== Number.NEGATIVE_INFINITY) {
      throw new SamplingInvalidInputError(
        'INVALID_LOG_WEIGHT',
        `log-weight at index ${index} must be a finite number or -Infinity`,
      )
    }

    if (logWeight !== Number.NEGATIVE_INFINITY) {
      finiteCount += 1
    }
  }

  return finiteCount
}

/** The eligibility vocabulary one weighted sampler reports in its size errors. */
export type WeightedSampleDomain = 'weights' | 'log-weights'

interface WeightedSampleDomainNames {
  readonly arrayName: string
  readonly eligibleDescription: string
}

const WEIGHTED_SAMPLE_DOMAINS: Readonly<Record<WeightedSampleDomain, WeightedSampleDomainNames>> = {
  weights: { arrayName: 'weights', eligibleDescription: 'positive weights' },
  'log-weights': { arrayName: 'logWeights', eligibleDescription: 'finite log-weights' },
}

export function assertWeightedSampleSize(
  sampleSize: number,
  weightsLength: number,
  eligibleCount: number,
  domain: WeightedSampleDomain,
): void {
  const { arrayName, eligibleDescription } = WEIGHTED_SAMPLE_DOMAINS[domain]

  if (!Number.isSafeInteger(sampleSize) || sampleSize < 0 || sampleSize > weightsLength) {
    throw new SamplingInvalidInputError(
      'INVALID_SAMPLE_SIZE',
      `sampleSize must be a non-negative safe integer no larger than ${arrayName}.length`,
    )
  }

  if (sampleSize > eligibleCount) {
    throw new SamplingInvalidInputError(
      'INSUFFICIENT_POSITIVE_WEIGHT',
      `sampleSize must not exceed the number of ${eligibleDescription}`,
    )
  }
}
