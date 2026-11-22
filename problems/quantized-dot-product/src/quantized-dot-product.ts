import { QuantizedDotProductInvalidInputError } from './errors'

export interface PackedWeights {
  /** Four two-bit codes per byte, starting at the least significant bits. */
  readonly codes: Uint8Array
  /** Number of weights, excluding padding in the final byte. */
  readonly length: number
}

const levels = [-0.75, -0.25, 0.25, 0.75] as const

/**
 * Quantize finite weights on the two-bit SEQ grid with clipping range one.
 * The first weight occupies the low two bits. Unused high bits are zero.
 * @throws {QuantizedDotProductInvalidInputError} NON_FINITE_WEIGHT for a nonfinite weight.
 */
export function packWeights(weights: Float32Array): PackedWeights {
  const codes = new Uint8Array(Math.ceil(weights.length / 4))
  for (let i = 0; i < weights.length; i++) {
    const weight = weights[i]
    if (!Number.isFinite(weight)) {
      throw new QuantizedDotProductInvalidInputError('NON_FINITE_WEIGHT', 'Weights must be finite.')
    }
    // Nearest-even rounding of 2*w - 0.5 sends the three boundary ties to codes 0, 2, 2.
    let code = 0
    if (weight > 0.5) {
      code = 3
    } else if (weight >= 0) {
      code = 2
    } else if (weight > -0.5) {
      code = 1
    }
    codes[Math.floor(i / 4)] |= code << (2 * (i % 4))
  }
  return { codes, length: weights.length }
}

function checkDimensions(weights: PackedWeights, input: Float32Array): void {
  if (weights.length !== input.length || weights.codes.length !== Math.ceil(input.length / 4)) {
    throw new QuantizedDotProductInvalidInputError('INVALID_DIMENSIONS', 'Packed and input dimensions must agree.')
  }
}

function levelAt(codes: Uint8Array, i: number): number {
  return levels[(codes[Math.floor(i / 4)] >> (2 * (i % 4))) & 3]
}

/**
 * Expand to a temporary Float32 row and multiply in index order.
 * @throws {QuantizedDotProductInvalidInputError} INVALID_DIMENSIONS for inconsistent lengths.
 */
export function expandedDot(weights: PackedWeights, input: Float32Array): number {
  checkDimensions(weights, input)
  const expanded = new Float32Array(input.length)
  for (let i = 0; i < expanded.length; i++) {
    expanded[i] = levelAt(weights.codes, i)
  }
  let sum = 0
  for (let i = 0; i < expanded.length; i++) {
    sum += expanded[i] * input[i]
  }
  return sum
}

/**
 * Decode each weight as it is multiplied, with constant extra space.
 * @throws {QuantizedDotProductInvalidInputError} INVALID_DIMENSIONS for inconsistent lengths.
 */
export function scalarDot(weights: PackedWeights, input: Float32Array): number {
  checkDimensions(weights, input)
  let sum = 0
  for (let i = 0; i < input.length; i++) {
    sum += levelAt(weights.codes, i) * input[i]
  }
  return sum
}

/**
 * Load a whole byte and accumulate its four products, then handle the final partial byte.
 * @throws {QuantizedDotProductInvalidInputError} INVALID_DIMENSIONS for inconsistent lengths.
 */
export function groupedDot(weights: PackedWeights, input: Float32Array): number {
  checkDimensions(weights, input)
  let sum = 0
  let i = 0
  for (let byte = 0; i + 4 <= input.length; byte++) {
    const codes = weights.codes[byte]
    sum += levels[codes & 3] * input[i++]
    sum += levels[(codes >> 2) & 3] * input[i++]
    sum += levels[(codes >> 4) & 3] * input[i++]
    sum += levels[codes >> 6] * input[i++]
  }
  for (; i < input.length; i++) {
    sum += levelAt(weights.codes, i) * input[i]
  }
  return sum
}
