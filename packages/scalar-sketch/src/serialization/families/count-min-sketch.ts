import { ScalarSketchParseError } from '../../errors'
import { COUNT_MIN_MAX_DEPTH } from '../../internal/validation'
import { MAX_UINT32, checkedProductStateByteLength, isPowerOfTwo, requireUnsignedInteger } from '../support'

/** Validate persisted grid dimensions and counter width, and derive the counter count its state must carry. */
export function validateCountMinDimensions(
  widthValue: unknown,
  depthValue: unknown,
  counterBitsValue: unknown,
): { readonly width: number; readonly depth: number; readonly counterCount: number } {
  const width = requireUnsignedInteger(widthValue, MAX_UINT32, 'Count-Min width')
  const depth = requireUnsignedInteger(depthValue, MAX_UINT32, 'Count-Min depth')
  if (width < 4 || !isPowerOfTwo(width) || depth < 1 || depth > COUNT_MIN_MAX_DEPTH || counterBitsValue !== 32) {
    throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min dimensions or counter width are invalid')
  }
  checkedProductStateByteLength(width, depth, Uint32Array.BYTES_PER_ELEMENT, 'Count-Min state')
  return { width, depth, counterCount: width * depth }
}

/** Every row of counters sums to exactly the total weight, and no prefix of a row exceeds it. */
export function validateCountMinState(
  counters: ArrayLike<number>,
  width: number,
  depth: number,
  totalWeight: number,
): void {
  for (let row = 0; row < depth; row += 1) {
    let rowSum = 0
    for (let column = 0; column < width; column += 1) {
      rowSum += counters[row * width + column]
      if (rowSum > totalWeight) {
        throw new ScalarSketchParseError('INVALID_STATE', 'Count-Min row sum exceeds totalWeight')
      }
    }
    if (rowSum !== totalWeight) {
      throw new ScalarSketchParseError('INVALID_STATE', 'Every Count-Min row sum must equal totalWeight')
    }
  }
}
