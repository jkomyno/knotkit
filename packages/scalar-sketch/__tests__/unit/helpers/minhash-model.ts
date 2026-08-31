import { xxh64 } from '@knotkit/hash'

const UINT32_MAX = 0xffff_ffff
const UINT64_MASK = 0xffff_ffff_ffff_ffffn
const SPLITMIX64_INCREMENT = 0x9e37_79b9_7f4a_7c15n
const MINHASH_DOMAIN = 0x4d49_4e48_4153_4801n

export interface MinHashModel {
  readonly signatureSize: number
  readonly signatureWords: number[]
  observed: boolean
}

export function minHashModel(signatureSize: number): MinHashModel {
  return {
    signatureSize,
    signatureWords: Array<number>(signatureSize * 2).fill(UINT32_MAX),
    observed: false,
  }
}

/** Independent scalar transcription of the documented SplitMix64 coordinate schedule. */
export function modelMinHashCoordinateSeeds(seed: bigint, signatureSize: number): bigint[] {
  const seeds: bigint[] = []
  let state = (seed ^ MINHASH_DOMAIN) & UINT64_MASK

  for (let coordinate = 0; coordinate < signatureSize; coordinate += 1) {
    state = (state + SPLITMIX64_INCREMENT) & UINT64_MASK
    let mixed = state
    mixed = ((mixed ^ (mixed >> 30n)) * 0xbf58_476d_1ce4_e5b9n) & UINT64_MASK
    mixed = ((mixed ^ (mixed >> 27n)) * 0x94d0_49bb_1331_11ebn) & UINT64_MASK
    seeds.push((mixed ^ (mixed >> 31n)) & UINT64_MASK)
  }

  return seeds
}

export function modelUpdateString(model: MinHashModel, value: string, seed: bigint): void {
  modelUpdate(model, seed, (coordinateSeed) => xxh64(coordinateSeed).string(value))
}

export function modelUpdateBytes(model: MinHashModel, value: Uint8Array, seed: bigint): void {
  modelUpdate(model, seed, (coordinateSeed) => xxh64(coordinateSeed).bytes(value))
}

export function modelUpdateUint32(model: MinHashModel, value: number, seed: bigint): void {
  modelUpdate(model, seed, (coordinateSeed) => xxh64(coordinateSeed).uint32(value))
}

export function modelUpdateUint64(model: MinHashModel, value: bigint, seed: bigint): void {
  modelUpdate(model, seed, (coordinateSeed) => xxh64(coordinateSeed).uint64(value))
}

export function modelMergeMinHash(target: MinHashModel, source: MinHashModel): void {
  for (let coordinate = 0; coordinate < target.signatureSize; coordinate += 1) {
    const offset = coordinate * 2
    const targetLow = target.signatureWords[offset]
    const targetHigh = target.signatureWords[offset + 1]
    const sourceLow = source.signatureWords[offset]
    const sourceHigh = source.signatureWords[offset + 1]

    if (sourceHigh < targetHigh || (sourceHigh === targetHigh && sourceLow < targetLow)) {
      target.signatureWords[offset] = sourceLow
      target.signatureWords[offset + 1] = sourceHigh
    }
  }
  target.observed ||= source.observed
}

export function modelReduceMinHash(source: MinHashModel, targetSignatureSize: number): MinHashModel {
  return {
    signatureSize: targetSignatureSize,
    signatureWords: source.signatureWords.slice(0, targetSignatureSize * 2),
    observed: source.observed,
  }
}

export function modelMinHashSimilarity(left: MinHashModel, right: MinHashModel): number {
  if (!left.observed || !right.observed) {
    return left.observed === right.observed ? 1 : 0
  }

  let equalCoordinates = 0
  for (let coordinate = 0; coordinate < left.signatureSize; coordinate += 1) {
    const offset = coordinate * 2
    if (
      left.signatureWords[offset] === right.signatureWords[offset] &&
      left.signatureWords[offset + 1] === right.signatureWords[offset + 1]
    ) {
      equalCoordinates += 1
    }
  }
  return equalCoordinates / left.signatureSize
}

function modelUpdate(model: MinHashModel, seed: bigint, digest: (coordinateSeed: bigint) => bigint): void {
  const coordinateSeeds = modelMinHashCoordinateSeeds(seed, model.signatureSize)

  for (let coordinate = 0; coordinate < model.signatureSize; coordinate += 1) {
    const value = digest(coordinateSeeds[coordinate])
    const low = Number(value & 0xffff_ffffn)
    const high = Number(value >> 32n)
    const offset = coordinate * 2
    const currentLow = model.signatureWords[offset]
    const currentHigh = model.signatureWords[offset + 1]

    if (high < currentHigh || (high === currentHigh && low < currentLow)) {
      model.signatureWords[offset] = low
      model.signatureWords[offset + 1] = high
    }
  }
  model.observed = true
}
