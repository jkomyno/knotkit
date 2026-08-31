import { xxh64 } from '@knotkit/hash'

const UINT64_MASK = 0xffff_ffff_ffff_ffffn
const SPLITMIX64_INCREMENT = 0x9e37_79b9_7f4a_7c15n
const COUNT_MIN_DOMAIN = 0x434d_5300_0000_0001n

export interface CountMinSketchModel {
  readonly width: number
  readonly depth: number
  readonly counters: number[]
  totalWeight: number
}

export function countMinSketchModel(width: number, depth: number): CountMinSketchModel {
  return { width, depth, counters: Array<number>(width * depth).fill(0), totalWeight: 0 }
}

/** Independent scalar transcription of the documented SplitMix64 row schedule. */
export function modelCountMinRowSeeds(seed: bigint, depth: number): bigint[] {
  const seeds: bigint[] = []
  let state = (seed ^ COUNT_MIN_DOMAIN) & UINT64_MASK

  for (let row = 0; row < depth; row += 1) {
    state = (state + SPLITMIX64_INCREMENT) & UINT64_MASK
    let mixed = state
    mixed = ((mixed ^ (mixed >> 30n)) * 0xbf58_476d_1ce4_e5b9n) & UINT64_MASK
    mixed = ((mixed ^ (mixed >> 27n)) * 0x94d0_49bb_1331_11ebn) & UINT64_MASK
    seeds.push((mixed ^ (mixed >> 31n)) & UINT64_MASK)
  }

  return seeds
}

export function modelUpdateUint32(model: CountMinSketchModel, value: number, weight: number, seed: bigint): void {
  if (weight === 0) {
    return
  }

  const columns = modelColumns(value, model.width, model.depth, seed)
  for (let row = 0; row < model.depth; row += 1) {
    const index = row * model.width + columns[row]
    model.counters[index] += weight
  }
  model.totalWeight += weight
}

export function modelEstimateUint32(model: CountMinSketchModel, value: number, seed: bigint): number {
  const columns = modelColumns(value, model.width, model.depth, seed)
  let estimate = Number.POSITIVE_INFINITY
  for (let row = 0; row < model.depth; row += 1) {
    estimate = Math.min(estimate, model.counters[row * model.width + columns[row]])
  }
  return estimate
}

export function modelMergeCountMin(target: CountMinSketchModel, source: CountMinSketchModel): void {
  for (let index = 0; index < target.counters.length; index += 1) {
    target.counters[index] += source.counters[index]
  }
  target.totalWeight += source.totalWeight
}

export function modelReduceCountMin(
  source: CountMinSketchModel,
  targetWidth: number,
  targetDepth: number,
): CountMinSketchModel {
  const target = countMinSketchModel(targetWidth, targetDepth)

  for (let row = 0; row < targetDepth; row += 1) {
    for (let sourceColumn = 0; sourceColumn < source.width; sourceColumn += 1) {
      target.counters[row * targetWidth + (sourceColumn % targetWidth)] +=
        source.counters[row * source.width + sourceColumn]
    }
  }
  target.totalWeight = source.totalWeight
  return target
}

function modelColumns(value: number, width: number, depth: number, seed: bigint): number[] {
  return modelCountMinRowSeeds(seed, depth).map((rowSeed) => Number(xxh64(rowSeed).uint32(value) % BigInt(width)))
}
