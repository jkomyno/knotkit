interface BinaryValue {
  readonly coefficient: bigint
  readonly exponent: number
}

const SIGNIFICAND_BITS = 52n
const HIDDEN_BIT = 1n << SIGNIFICAND_BITS

function readBinaryValue(view: DataView, value: number): BinaryValue {
  view.setFloat64(0, value)
  const bits = view.getBigUint64(0)
  const exponentField = Number((bits >> SIGNIFICAND_BITS) & 0x7ffn)
  const fraction = bits & (HIDDEN_BIT - 1n)
  const significand = exponentField === 0 ? fraction : HIDDEN_BIT | fraction

  return {
    coefficient: bits >> 63n === 0n ? significand : -significand,
    exponent: Math.max(1, exponentField) - 1075,
  }
}

function add(left: BinaryValue, right: BinaryValue): BinaryValue {
  if (left.coefficient === 0n) {
    return right
  }

  if (right.coefficient === 0n) {
    return left
  }

  const exponent = Math.min(left.exponent, right.exponent)

  return {
    coefficient:
      (left.coefficient << BigInt(left.exponent - exponent)) + (right.coefficient << BigInt(right.exponent - exponent)),
    exponent,
  }
}

function roundToNumber({ coefficient, exponent }: BinaryValue): number {
  if (coefficient === 0n) {
    return 0
  }

  const negative = coefficient < 0n
  const absolute = negative ? -coefficient : coefficient
  const discarded = Math.max(0, absolute.toString(2).length - 53, -1074 - exponent)
  const shift = BigInt(discarded)

  let rounded = absolute >> shift

  if (discarded > 0) {
    const remainder = absolute - (rounded << shift)
    const halfway = 1n << (shift - 1n)

    if (remainder > halfway || (remainder === halfway && (rounded & 1n) !== 0n)) {
      rounded += 1n
    }
  }

  const magnitude = Number(rounded) * 2 ** (exponent + discarded)

  return negative ? -magnitude : magnitude
}

/** Accumulate binary64 inputs exactly when intermediate powers can overflow before cancellation. */
export function exactWeightedMoment(
  values: readonly number[],
  probabilities: readonly number[],
  order: number,
  center: number,
): number {
  const view = new DataView(new ArrayBuffer(8))
  const negativeCenter = readBinaryValue(view, -center)
  const power = BigInt(order)

  let total: BinaryValue = { coefficient: 0n, exponent: 0 }

  for (let i = 0; i < values.length; i += 1) {
    const probability = probabilities[i]

    if (probability === 0) {
      continue
    }

    const offset = add(readBinaryValue(view, values[i]), negativeCenter)
    const weight = readBinaryValue(view, probability)

    total = add(total, {
      coefficient: weight.coefficient * offset.coefficient ** power,
      exponent: weight.exponent + offset.exponent * order,
    })
  }

  return roundToNumber(total)
}
