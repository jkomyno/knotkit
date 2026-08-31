const HASH_BITS = 64
const ALPHA_INFINITY = 1 / (2 * Math.log(2))

export interface HyperLogLogModel {
  readonly precision: number
  readonly registers: number[]
}

export function hyperLogLogModel(precision: number): HyperLogLogModel {
  return { precision, registers: Array<number>(2 ** precision).fill(0) }
}

/** Replay one little-endian pair of XXH64 words through the published bit layout. */
export function modelHyperLogLogDigest(model: HyperLogLogModel, low: number, high: number): void {
  const digest = (BigInt(high) << 32n) | BigInt(low)
  const remainingBitCount = HASH_BITS - model.precision
  const index = Number(digest >> BigInt(remainingBitCount))
  const remainingMask = (1n << BigInt(remainingBitCount)) - 1n
  const remaining = digest & remainingMask
  let rank = remainingBitCount + 1

  for (let bit = remainingBitCount - 1; bit >= 0; bit -= 1) {
    if ((remaining & (1n << BigInt(bit))) !== 0n) {
      rank = remainingBitCount - bit
      break
    }
  }

  model.registers[index] = Math.max(model.registers[index], rank)
}

/** Reduce registers by interpreting dropped index bits as the new rank prefix. */
export function modelReduceHyperLogLog(source: HyperLogLogModel, targetPrecision: number): HyperLogLogModel {
  const reduced = hyperLogLogModel(targetPrecision)
  const discardedBitCount = source.precision - targetPrecision
  const discardedMask = (1 << discardedBitCount) - 1

  for (let sourceIndex = 0; sourceIndex < source.registers.length; sourceIndex += 1) {
    const sourceRank = source.registers[sourceIndex]
    if (sourceRank === 0) {
      continue
    }

    const discarded = sourceIndex & discardedMask
    let candidate = sourceRank + discardedBitCount
    if (discarded !== 0) {
      candidate = Math.clz32(discarded) - (32 - discardedBitCount) + 1
    }

    const targetIndex = sourceIndex >>> discardedBitCount
    reduced.registers[targetIndex] = Math.max(reduced.registers[targetIndex], candidate)
  }

  return reduced
}

export function modelMergeHyperLogLog(target: HyperLogLogModel, source: HyperLogLogModel): void {
  for (let index = 0; index < target.registers.length; index += 1) {
    target.registers[index] = Math.max(target.registers[index], source.registers[index])
  }
}

/** Independent transcription of Ertl's improved raw estimator, Algorithm 6. */
export function modelHyperLogLogEstimate(model: HyperLogLogModel): number {
  const registerCount = model.registers.length
  const remainingBitCount = HASH_BITS - model.precision
  const multiplicities = Array<number>(remainingBitCount + 2).fill(0)

  for (const register of model.registers) {
    multiplicities[register] += 1
  }

  if (multiplicities[0] === registerCount) {
    return 0
  }

  let denominator = registerCount * tau(1 - multiplicities[remainingBitCount + 1] / registerCount)
  for (let rank = remainingBitCount; rank >= 1; rank -= 1) {
    denominator = 0.5 * (denominator + multiplicities[rank])
  }
  denominator += registerCount * sigma(multiplicities[0] / registerCount)

  return (ALPHA_INFINITY * registerCount * registerCount) / denominator
}

function sigma(value: number): number {
  if (value === 1) {
    return Number.POSITIVE_INFINITY
  }

  let power = value
  let multiplier = 1
  let sum = value
  while (true) {
    power *= power
    const previous = sum
    sum += power * multiplier
    multiplier *= 2
    if (sum === previous) {
      return sum
    }
  }
}

function tau(value: number): number {
  if (value === 0 || value === 1) {
    return 0
  }

  let root = value
  let multiplier = 1
  let sum = 1 - value
  while (true) {
    root = Math.sqrt(root)
    const previous = sum
    multiplier *= 0.5
    sum -= (1 - root) ** 2 * multiplier
    if (sum === previous) {
      return sum / 3
    }
  }
}
