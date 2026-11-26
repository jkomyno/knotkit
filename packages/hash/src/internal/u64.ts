/**
 * Unsigned 64-bit arithmetic represented as low then high 32-bit words.
 *
 * Every function writes its result into a caller-owned typed array to keep
 * hashing kernels allocation-free.
 */
export function add64(out: Uint32Array, leftLow: number, leftHigh: number, rightLow: number, rightHigh: number): void {
  const low = (leftLow + rightLow) >>> 0

  out[0] = low
  out[1] = (leftHigh + rightHigh + Number(low < leftLow)) >>> 0
}

/** Write `left - right (mod 2^64)` into `out`. */
export function subtract64(
  out: Uint32Array,
  leftLow: number,
  leftHigh: number,
  rightLow: number,
  rightHigh: number,
): void {
  const low = (leftLow - rightLow) >>> 0

  out[0] = low
  out[1] = (leftHigh - rightHigh - Number(leftLow < rightLow)) >>> 0
}

/** Write `left XOR right` into `out`. */
export function xor64(out: Uint32Array, leftLow: number, leftHigh: number, rightLow: number, rightHigh: number): void {
  out[0] = (leftLow ^ rightLow) >>> 0
  out[1] = (leftHigh ^ rightHigh) >>> 0
}

/** Write `value << distance (mod 2^64)` into `out`. `distance` is in `[0, 63]`. */
export function shiftLeft64(out: Uint32Array, low: number, high: number, distance: number): void {
  if (distance === 0) {
    out[0] = low
    out[1] = high
    return
  }

  if (distance < 32) {
    out[0] = (low << distance) >>> 0
    out[1] = ((high << distance) | (low >>> (32 - distance))) >>> 0
    return
  }

  out[0] = 0
  out[1] = (low << (distance - 32)) >>> 0
}

/** Write `value >>> distance` into `out`. `distance` is in `[0, 63]`. */
export function shiftRight64(out: Uint32Array, low: number, high: number, distance: number): void {
  if (distance === 0) {
    out[0] = low
    out[1] = high
    return
  }

  if (distance < 32) {
    out[0] = ((low >>> distance) | (high << (32 - distance))) >>> 0
    out[1] = high >>> distance
    return
  }

  out[0] = high >>> (distance - 32)
  out[1] = 0
}

/** Write `value` rotated left by `distance` into `out`. `distance` is in `[0, 63]`. */
export function rotateLeft64(out: Uint32Array, low: number, high: number, distance: number): void {
  if (distance === 0) {
    out[0] = low
    out[1] = high
    return
  }

  if (distance === 32) {
    out[0] = high
    out[1] = low
    return
  }

  if (distance < 32) {
    out[0] = ((low << distance) | (high >>> (32 - distance))) >>> 0
    out[1] = ((high << distance) | (low >>> (32 - distance))) >>> 0
    return
  }

  const shift = distance - 32

  out[0] = ((high << shift) | (low >>> (32 - shift))) >>> 0
  out[1] = ((low << shift) | (high >>> (32 - shift))) >>> 0
}

/** Write the exact unsigned 32-bit product into `out` as low then high words. */
export function multiply32x32To64(out: Uint32Array, left: number, right: number): void {
  out[0] = Math.imul(left, right) >>> 0
  out[1] = multiply32High(left, right)
}

/** Write the low 64 bits of `left * right` into `out`. */
export function multiply64Low(
  out: Uint32Array,
  leftLow: number,
  leftHigh: number,
  rightLow: number,
  rightHigh: number,
): void {
  multiply32x32To64(out, leftLow, rightLow)
  out[1] = (out[1] + Math.imul(leftLow, rightHigh) + Math.imul(leftHigh, rightLow)) >>> 0
}

/** Write the exact unsigned 128-bit product into `out` as four low-to-high words. */
export function multiply64To128(
  out: Uint32Array,
  leftLow: number,
  leftHigh: number,
  rightLow: number,
  rightHigh: number,
): void {
  const product00Low = Math.imul(leftLow, rightLow) >>> 0
  const product00High = multiply32High(leftLow, rightLow)
  const product01Low = Math.imul(leftLow, rightHigh) >>> 0
  const product01High = multiply32High(leftLow, rightHigh)
  const product10Low = Math.imul(leftHigh, rightLow) >>> 0
  const product10High = multiply32High(leftHigh, rightLow)
  const product11Low = Math.imul(leftHigh, rightHigh) >>> 0
  const product11High = multiply32High(leftHigh, rightHigh)
  const middle = product00High + product01Low + product10Low
  const high = product01High + product10High + product11Low + Math.floor(middle / 0x1_0000_0000)

  out[0] = product00Low
  out[1] = middle >>> 0
  out[2] = high >>> 0
  out[3] = (product11High + Math.floor(high / 0x1_0000_0000)) >>> 0
}

function multiply32High(left: number, right: number): number {
  const leftLow = left & 0xffff
  const leftHigh = left >>> 16
  const rightLow = right & 0xffff
  const rightHigh = right >>> 16
  const lowProduct = leftLow * rightLow
  const crossProduct = leftLow * rightHigh + leftHigh * rightLow

  return (leftHigh * rightHigh + Math.floor((crossProduct + Math.floor(lowProduct / 0x1_0000)) / 0x1_0000)) >>> 0
}
