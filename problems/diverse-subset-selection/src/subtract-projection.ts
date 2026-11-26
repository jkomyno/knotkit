/**
 * Subtract the component of `residual` along `unitDirection` in place and return
 * the squared length of the remaining vector. Takes O(d) time and O(1) extra space.
 *
 * The caller supplies finite vectors of equal dimension, a unit direction, and
 * non-overlapping storage.
 */
export function subtractProjection(residual: Float64Array, unitDirection: ArrayLike<number>): number {
  let projection = 0

  for (let coordinate = 0; coordinate < residual.length; coordinate += 1) {
    projection += residual[coordinate] * unitDirection[coordinate]
  }

  let squaredNorm = 0

  for (let coordinate = 0; coordinate < residual.length; coordinate += 1) {
    const remaining = residual[coordinate] - projection * unitDirection[coordinate]

    residual[coordinate] = remaining
    squaredNorm += remaining * remaining
  }

  return squaredNorm
}
