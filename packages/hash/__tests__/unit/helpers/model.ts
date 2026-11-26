const UINT32_MASK = 0xffff_ffffn
const UINT64_MASK = (1n << 64n) - 1n
const UINT128_MASK = (1n << 128n) - 1n

export function wordsToUint64(low: number, high: number): bigint {
  return (BigInt(high) << 32n) | BigInt(low)
}

export function wordsToUint128(words: Uint32Array): bigint {
  return words.reduceRight((value, word) => (value << 32n) | BigInt(word), 0n)
}

export function uint64ToWords(value: bigint): readonly [number, number] {
  const normalized = BigInt.asUintN(64, value)

  return [Number(normalized & UINT32_MASK), Number(normalized >> 32n)]
}

export function addReference(left: bigint, right: bigint): bigint {
  return BigInt.asUintN(64, left + right)
}

export function subtractReference(left: bigint, right: bigint): bigint {
  return BigInt.asUintN(64, left - right)
}

export function shiftLeftReference(value: bigint, distance: bigint): bigint {
  return BigInt.asUintN(64, value << distance)
}

export function shiftRightReference(value: bigint, distance: bigint): bigint {
  return BigInt.asUintN(64, value) >> distance
}

export function rotateLeftReference(value: bigint, distance: bigint): bigint {
  const normalized = BigInt.asUintN(64, value)

  return BigInt.asUintN(64, (normalized << distance) | (normalized >> (64n - distance)))
}

export function multiply64LowReference(left: bigint, right: bigint): bigint {
  return BigInt.asUintN(64, left * right)
}

export function multiply64To128Reference(left: bigint, right: bigint): bigint {
  return BigInt.asUintN(128, (left & UINT64_MASK) * (right & UINT64_MASK)) & UINT128_MASK
}
