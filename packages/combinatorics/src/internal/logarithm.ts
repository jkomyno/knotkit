const SIGNIFICANT_BITS = 53
const MAX_SIGNIFICAND = 1n << BigInt(SIGNIFICANT_BITS)

/** Keep only the high bits of a count before conversion so the double stays finite. */
export function logBigInt(value: bigint): number {
  if (value <= MAX_SIGNIFICAND) {
    return Math.log(Number(value))
  }

  const shift = value.toString(2).length - SIGNIFICANT_BITS
  return Math.log(Number(value >> BigInt(shift))) + shift * Math.LN2
}
