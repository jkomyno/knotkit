const MODEL_SALTS = [
  0x47b6_137b, 0x4497_4d91, 0x8824_ad5b, 0xa2b7_289d, 0x7054_95c7, 0x2df1_424b, 0x9efc_4947, 0x5c6b_fb31,
] as const

const WORDS_PER_BLOCK = 8
const BITS_PER_LANE = 32
const BINOMIAL_COEFFICIENTS = [1, 8, 28, 56, 70, 56, 28, 8, 1] as const

export interface SplitBlockBloomFilterModel {
  readonly blocks: number[][]
  updateAttempts: bigint
}

export function modelBlockCount(expectedEntries: number, targetFalsePositiveProbability = 0.01): number {
  let blockCount = 1

  while (modelFalsePositiveProbability(BigInt(expectedEntries), blockCount) > targetFalsePositiveProbability) {
    blockCount *= 2
  }

  return blockCount
}

export function splitBlockBloomFilterModel(blockCount: number): SplitBlockBloomFilterModel {
  return {
    blocks: Array.from({ length: blockCount }, () => Array<number>(WORDS_PER_BLOCK).fill(0)),
    updateAttempts: 0n,
  }
}

export function modelUpdateDigest(model: SplitBlockBloomFilterModel, low: number, high: number): void {
  const blockIndex = Number((BigInt(high) * BigInt(model.blocks.length)) >> 32n)
  const block = model.blocks[blockIndex]

  for (let lane = 0; lane < WORDS_PER_BLOCK; lane += 1) {
    const product = BigInt(low) * BigInt(MODEL_SALTS[lane])
    const bitIndex = Number((product & 0xffff_ffffn) >> 27n)

    block[lane] = (block[lane] + 2 ** bitIndex - (block[lane] & (2 ** bitIndex))) >>> 0
  }

  model.updateAttempts += 1n
}

export function modelFold(source: SplitBlockBloomFilterModel, targetBlockCount: number): SplitBlockBloomFilterModel {
  const folded = splitBlockBloomFilterModel(targetBlockCount)
  const sourceBlocksPerTarget = source.blocks.length / targetBlockCount

  for (let sourceBlock = 0; sourceBlock < source.blocks.length; sourceBlock += 1) {
    const destination = folded.blocks[Math.floor(sourceBlock / sourceBlocksPerTarget)]
    const block = source.blocks[sourceBlock]

    for (let lane = 0; lane < WORDS_PER_BLOCK; lane += 1) {
      destination[lane] = (destination[lane] | block[lane]) >>> 0
    }
  }

  folded.updateAttempts = source.updateAttempts
  return folded
}

export function modelWords(model: SplitBlockBloomFilterModel): Uint32Array {
  return Uint32Array.from(model.blocks.flat())
}

export function modelFalsePositiveProbability(updateAttempts: bigint, blockCount: number): number {
  if (updateAttempts === 0n) {
    return 0
  }

  const attempts = Number(updateAttempts)

  let estimate = 0

  for (let selectedLanes = 0; selectedLanes <= WORDS_PER_BLOCK; selectedLanes += 1) {
    const laneAvoidance = Math.pow((BITS_PER_LANE - 1) / BITS_PER_LANE, selectedLanes)
    const missesAllSelectedLanes = Math.pow(1 - (1 - laneAvoidance) / blockCount, attempts)

    estimate += (selectedLanes % 2 === 0 ? 1 : -1) * BINOMIAL_COEFFICIENTS[selectedLanes] * missesAllSelectedLanes
  }

  return Math.min(1, Math.max(Number.EPSILON, estimate))
}
