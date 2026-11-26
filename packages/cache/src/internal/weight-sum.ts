/** A sum of validated weights, retaining contributions across additions and removals. */
export interface WeightSum {
  /** The exact sum rounded to the nearest representable number. */
  readonly value: number
  readonly add: (delta: number) => void
  /** Compare the sum after a hypothetical replacement against a bound, without changing it. */
  readonly compare: (bound: number, removed?: number, added?: number) => -1 | 0 | 1
  readonly clear: () => void
}

/** Round a nonnegative sum in Number.MIN_VALUE units back to binary64. */
function roundedWeight(value: bigint): number {
  const shift = Math.max(0, value.toString(2).length - 53)

  if (shift === 0) {
    return Number(value) * Number.MIN_VALUE
  }

  let significand = value >> BigInt(shift)
  const remainder = value - (significand << BigInt(shift))
  const halfway = 1n << BigInt(shift - 1)

  // Round once, to nearest with ties to even, before scaling by a power of two.
  if (remainder > halfway || (remainder === halfway && (significand & 1n) !== 0n)) {
    significand += 1n
  }

  return Number(significand) * 2 ** (shift - 1074)
}

/**
 * Keep safe integer sums as numbers. Otherwise accumulate exact integer
 * multiples of Number.MIN_VALUE: every finite binary64 value is such a
 * multiple. This preserves small weights even beside much larger ones and
 * makes capacity comparisons independent of summation order. The integer
 * needs at most 2098 bits while the total stays within a finite capacity.
 */
export function createWeightSum(): WeightSum {
  let integer = 0
  let exact: bigint | undefined
  const bits = new DataView(new ArrayBuffer(8))
  const fractionMask = (1n << 52n) - 1n

  function units(value: number): bigint {
    bits.setFloat64(0, Math.abs(value))
    const representation = bits.getBigUint64(0)
    const exponent = Number(representation >> 52n)
    const fraction = representation & fractionMask
    const magnitude = exponent === 0 ? fraction : (fraction | (1n << 52n)) << BigInt(exponent - 1)

    return value < 0 ? -magnitude : magnitude
  }

  return {
    get value() {
      return exact === undefined ? integer : roundedWeight(exact)
    },
    add: (delta) => {
      if (exact === undefined && Number.isSafeInteger(delta) && Number.isSafeInteger(integer + delta)) {
        integer += delta
      } else {
        exact = (exact ?? units(integer)) + units(delta)
      }
    },
    compare: (bound, removed = 0, added = 0) => {
      if (
        exact === undefined &&
        Number.isSafeInteger(bound) &&
        Number.isSafeInteger(removed) &&
        Number.isSafeInteger(added)
      ) {
        // Subtract on each side, so an oversized proposed sum cannot round.
        const remaining = integer - removed
        const available = bound - added

        return remaining < available ? -1 : remaining > available ? 1 : 0
      }

      const difference = (exact ?? units(integer)) - units(removed) + units(added) - units(bound)

      return difference < 0n ? -1 : difference > 0n ? 1 : 0
    },
    clear: () => {
      integer = 0
      exact = undefined
    },
  }
}
