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
