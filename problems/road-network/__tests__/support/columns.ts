/**
 * Index of the first entry where two result columns differ, or `-1` when they
 * agree.
 *
 * Compares by hand rather than with `toEqual`, which walks a 264,346-entry
 * typed array through the assertion machinery and turns a byte-for-byte check
 * into the slowest thing in the suite.
 */
function firstDifference(left: Float64Array | Int32Array, right: Float64Array | Int32Array): number {
  if (left.length !== right.length) {
    return Math.min(left.length, right.length)
  }

  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      return index
    }
  }

  return -1
}

/**
 * Fail with the first differing entry when two columns disagree.
 *
 * Throws instead of asserting so the message can name the vertex and both
 * values, and so a loop over 264,347 entries stays one comparison rather than
 * one assertion.
 */
export function expectSameColumn(
  left: Float64Array | Int32Array,
  right: Float64Array | Int32Array,
  label: string,
): void {
  const index = firstDifference(left, right)

  if (index !== -1) {
    throw new Error(`${label}: entry ${index} is ${String(left[index])} and ${String(right[index])}`)
  }
}
