import type { AnyHashIdentity } from 'knotkit/hash'
import type { SplitBlockBloomFilterMetadata, SplitBlockBloomFilterOptions } from '../split-block-bloom-filter'
import { ScalarSketchInvalidInputError } from '../errors'
import { assertSketchesCompatible, SINGLE_SEED_SCHEDULE } from './compatibility'
import type { ScalarKind, SketchCompatibilityIdentity } from './compatibility'
import { bindScalarHash } from './hash'
import { attachInternalState, readInternalState } from './state'
import {
  DEFAULT_HASH_SEED,
  DEFAULT_SPLIT_BLOCK_FALSE_POSITIVE_RATE,
  assertPositiveSafeInteger,
  assertProbability,
  checkedStateByteLength,
} from './validation'

const WORDS_PER_BLOCK = 8
const BYTES_PER_BLOCK = WORDS_PER_BLOCK * Uint32Array.BYTES_PER_ELEMENT
const BITS_PER_LANE = 32
const UINT64_MAX = 0xffff_ffff_ffff_ffffn
const MAX_BLOCK_COUNT = (64 * 1_024 * 1_024) / BYTES_PER_BLOCK
const BINOMIAL_COEFFICIENTS_FOR_EIGHT = [1, 8, 28, 56, 70, 56, 28, 8, 1] as const

const SALT_0 = 0x47b6_137b
const SALT_1 = 0x4497_4d91
const SALT_2 = 0x8824_ad5b
const SALT_3 = 0xa2b7_289d
const SALT_4 = 0x7054_95c7
const SALT_5 = 0x2df1_424b
const SALT_6 = 0x9efc_4947
const SALT_7 = 0x5c6b_fb31

export interface SplitBlockBloomFilterData {
  readonly words: Uint32Array
  updateAttempts: bigint
}

interface ResolvedSplitBlockBloomFilterOptions {
  readonly blockCount: number
  readonly seed: bigint
}

interface BoundBloomHash<Value, Kind extends ScalarKind> {
  readonly scalarKind: Kind
  readonly identity: AnyHashIdentity
  readonly hashInto: (input: Value, out: Uint32Array) => void
}

interface InternalSplitBlockBloomFilter<Value, Kind extends ScalarKind> extends SplitBlockBloomFilterMetadata {
  readonly scalarKind: Kind
  update: (value: Value) => void
  mightContain: (value: Value) => boolean
  merge: (other: InternalSplitBlockBloomFilter<Value, Kind>) => void
  reduce: (targetBlockCount: number) => InternalSplitBlockBloomFilter<Value, Kind>
}

/** Resolve and validate the construction fields owned by split-block Bloom filters. */
export function resolveSplitBlockBloomFilterOptions(
  options: SplitBlockBloomFilterOptions,
): ResolvedSplitBlockBloomFilterOptions {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new ScalarSketchInvalidInputError('INVALID_DIMENSION', 'Split-block Bloom options must be an object')
  }

  const expectedEntries = assertPositiveSafeInteger(options.expectedEntries, 'expectedEntries')
  const targetFalsePositiveProbability = assertProbability(
    options.targetFalsePositiveProbability ?? DEFAULT_SPLIT_BLOCK_FALSE_POSITIVE_RATE,
    'targetFalsePositiveProbability',
  )
  const blockCount = blockCountFor(expectedEntries, targetFalsePositiveProbability)

  checkedStateByteLength(blockCount, BYTES_PER_BLOCK, 'split-block Bloom filter')

  return { blockCount, seed: options.seed ?? DEFAULT_HASH_SEED }
}

type SplitBlockBloomFilterByScalarKind = {
  readonly string: InternalSplitBlockBloomFilter<string, 'string'>
  readonly bytes: InternalSplitBlockBloomFilter<Uint8Array, 'bytes'>
  readonly uint32: InternalSplitBlockBloomFilter<number, 'uint32'>
  readonly uint64: InternalSplitBlockBloomFilter<bigint, 'uint64'>
}

export function buildSplitBlockBloomFilter<Kind extends ScalarKind>(
  scalarKind: Kind,
  options: ResolvedSplitBlockBloomFilterOptions,
  initialData?: SplitBlockBloomFilterData,
): SplitBlockBloomFilterByScalarKind[Kind]

export function buildSplitBlockBloomFilter(
  scalarKind: ScalarKind,
  { blockCount, seed }: ResolvedSplitBlockBloomFilterOptions,
  initialData?: SplitBlockBloomFilterData,
): SplitBlockBloomFilterByScalarKind[ScalarKind] {
  switch (scalarKind) {
    case 'string':
      return createSplitBlockBloomFilter(bindScalarHash('string', seed), blockCount, initialData)
    case 'bytes':
      return createSplitBlockBloomFilter(bindScalarHash('bytes', seed), blockCount, initialData)
    case 'uint32':
      return createSplitBlockBloomFilter(bindScalarHash('uint32', seed), blockCount, initialData)
    case 'uint64':
      return createSplitBlockBloomFilter(bindScalarHash('uint64', seed), blockCount, initialData)
  }
}

function createSplitBlockBloomFilter<Value, Kind extends ScalarKind>(
  hash: BoundBloomHash<Value, Kind>,
  blockCount: number,
  initialData?: SplitBlockBloomFilterData,
): InternalSplitBlockBloomFilter<Value, Kind> {
  const identity: SketchCompatibilityIdentity<'split-block-bloom-filter'> = Object.freeze({
    kind: 'split-block-bloom-filter',
    scalarKind: hash.scalarKind,
    hash: hash.identity,
    seedSchedule: SINGLE_SEED_SCHEDULE,
    config: Object.freeze({ blockCount }),
  })
  const data: SplitBlockBloomFilterData = initialData ?? {
    words: new Uint32Array(blockCount * WORDS_PER_BLOCK),
    updateAttempts: 0n,
  }
  const digest = new Uint32Array(2)
  const filter: InternalSplitBlockBloomFilter<Value, Kind> = {
    kind: 'split-block-bloom-filter',
    scalarKind: hash.scalarKind,
    blockCount,
    stateByteLength: blockCount * BYTES_PER_BLOCK,
    seed: hash.identity.seed,

    get updateCount(): bigint {
      return data.updateAttempts
    },

    get estimatedFalsePositiveProbability(): number {
      return estimateFalsePositiveProbability(data.updateAttempts, blockCount)
    },

    update(value): void {
      hash.hashInto(value, digest)

      if (data.updateAttempts >= UINT64_MAX) {
        throw new ScalarSketchInvalidInputError(
          'CAPACITY_EXCEEDED',
          'Split-block Bloom filter update count would exceed the unsigned 64-bit limit',
        )
      }

      insertDigest(data.words, blockCount, digest[0], digest[1])
      data.updateAttempts += 1n
    },

    mightContain(value): boolean {
      hash.hashInto(value, digest)
      return containsDigest(data.words, blockCount, digest[0], digest[1])
    },

    merge(other): void {
      const otherState = readInternalState<'split-block-bloom-filter', SplitBlockBloomFilterData>(
        other,
        'split-block-bloom-filter',
      )

      assertSketchesCompatible(identity, otherState.identity)

      if (other === filter) {
        return
      }

      if (otherState.data.updateAttempts > UINT64_MAX - data.updateAttempts) {
        throw new ScalarSketchInvalidInputError(
          'CAPACITY_EXCEEDED',
          'Merged split-block Bloom filter update count would exceed the unsigned 64-bit limit',
        )
      }

      for (let index = 0; index < data.words.length; index += 1) {
        data.words[index] |= otherState.data.words[index]
      }

      data.updateAttempts += otherState.data.updateAttempts
    },

    reduce(targetBlockCount): InternalSplitBlockBloomFilter<Value, Kind> {
      assertReductionTarget(targetBlockCount, blockCount)

      const targetWords = new Uint32Array(targetBlockCount * WORDS_PER_BLOCK)
      const sourceBlocksPerTarget = blockCount / targetBlockCount

      for (let sourceBlock = 0; sourceBlock < blockCount; sourceBlock += 1) {
        const sourceOffset = sourceBlock * WORDS_PER_BLOCK
        const destinationOffset = Math.floor(sourceBlock / sourceBlocksPerTarget) * WORDS_PER_BLOCK

        for (let lane = 0; lane < WORDS_PER_BLOCK; lane += 1) {
          targetWords[destinationOffset + lane] |= data.words[sourceOffset + lane]
        }
      }

      return createSplitBlockBloomFilter(hash, targetBlockCount, {
        words: targetWords,
        updateAttempts: data.updateAttempts,
      })
    },
  }

  attachInternalState(filter, { family: 'split-block-bloom-filter', identity, data })
  return Object.freeze(filter)
}

function blockCountFor(expectedEntries: number, targetFalsePositiveProbability: number): number {
  let blockCount = 1

  while (
    blockCount < MAX_BLOCK_COUNT &&
    estimateFalsePositiveProbabilityForCount(expectedEntries, blockCount) > targetFalsePositiveProbability
  ) {
    blockCount *= 2
  }

  if (estimateFalsePositiveProbabilityForCount(expectedEntries, blockCount) > targetFalsePositiveProbability) {
    throw new ScalarSketchInvalidInputError(
      'STATE_TOO_LARGE',
      'Split-block Bloom filter would exceed the 67108864-byte scalar-sketch state cap',
    )
  }

  return blockCount
}

function assertReductionTarget(targetBlockCount: number, sourceBlockCount: number): void {
  if (
    !Number.isSafeInteger(targetBlockCount) ||
    targetBlockCount < 1 ||
    targetBlockCount > sourceBlockCount ||
    !Number.isInteger(Math.log2(targetBlockCount))
  ) {
    throw new ScalarSketchInvalidInputError(
      'INVALID_REDUCTION',
      'Split-block Bloom reduction target must be a power of two no larger than the current block count',
    )
  }
}

function estimateFalsePositiveProbability(updateAttempts: bigint, blockCount: number): number {
  if (updateAttempts === 0n) {
    return 0
  }

  if (updateAttempts > BigInt(Number.MAX_SAFE_INTEGER)) {
    return 1
  }

  return estimateFalsePositiveProbabilityForCount(Number(updateAttempts), blockCount)
}

/**
 * Average `(1 - (31 / 32) ** load) ** 8` over a binomial block load.
 * Inclusion-exclusion reduces that expectation to nine constant-time terms.
 */
function estimateFalsePositiveProbabilityForCount(updateAttempts: number, blockCount: number): number {
  if (updateAttempts === 0) {
    return 0
  }

  let estimate = 0
  let compensation = 0

  for (let selectedLanes = 0; selectedLanes <= WORDS_PER_BLOCK; selectedLanes += 1) {
    const missedLaneProbability = 1 - Math.pow((BITS_PER_LANE - 1) / BITS_PER_LANE, selectedLanes)
    const blockMoment = Math.exp(updateAttempts * Math.log1p(-missedLaneProbability / blockCount))
    const signedTerm = (selectedLanes % 2 === 0 ? 1 : -1) * BINOMIAL_COEFFICIENTS_FOR_EIGHT[selectedLanes] * blockMoment
    const correctedTerm = signedTerm - compensation
    const nextEstimate = estimate + correctedTerm

    compensation = nextEstimate - estimate - correctedTerm
    estimate = nextEstimate
  }

  return Math.min(1, Math.max(Number.EPSILON, estimate))
}

function blockOffset(high: number, blockCount: number): number {
  return Math.floor((high * blockCount) / 0x1_0000_0000) * WORDS_PER_BLOCK
}

function laneMask(low: number, salt: number): number {
  return 1 << (Math.imul(low, salt) >>> 27)
}

function insertDigest(words: Uint32Array, blockCount: number, low: number, high: number): void {
  const offset = blockOffset(high, blockCount)

  words[offset] |= laneMask(low, SALT_0)
  words[offset + 1] |= laneMask(low, SALT_1)
  words[offset + 2] |= laneMask(low, SALT_2)
  words[offset + 3] |= laneMask(low, SALT_3)
  words[offset + 4] |= laneMask(low, SALT_4)
  words[offset + 5] |= laneMask(low, SALT_5)
  words[offset + 6] |= laneMask(low, SALT_6)
  words[offset + 7] |= laneMask(low, SALT_7)
}

function containsDigest(words: Uint32Array, blockCount: number, low: number, high: number): boolean {
  const offset = blockOffset(high, blockCount)

  return (
    (words[offset] & laneMask(low, SALT_0)) !== 0 &&
    (words[offset + 1] & laneMask(low, SALT_1)) !== 0 &&
    (words[offset + 2] & laneMask(low, SALT_2)) !== 0 &&
    (words[offset + 3] & laneMask(low, SALT_3)) !== 0 &&
    (words[offset + 4] & laneMask(low, SALT_4)) !== 0 &&
    (words[offset + 5] & laneMask(low, SALT_5)) !== 0 &&
    (words[offset + 6] & laneMask(low, SALT_6)) !== 0 &&
    (words[offset + 7] & laneMask(low, SALT_7)) !== 0
  )
}
