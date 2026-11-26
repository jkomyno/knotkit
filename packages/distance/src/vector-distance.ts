import { assertFiniteVectors, type NumericVector, scaledSumOfSquares } from './vector'

/**
 * Sum the absolute differences between corresponding coordinates. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION` or `NON_FINITE_COORDINATE`.
 */
export function manhattanDistance(first: NumericVector, second: NumericVector): number {
  assertFiniteVectors(first, second)
  let distance = 0

  for (let index = 0; index < first.length; index += 1) {
    distance += Math.abs(first[index] - second[index])
  }

  return distance
}

/**
 * Sum squared differences in coordinate order for inputs whose contract was checked by the caller.
 * The second vector may hold packed rows. Its window starts at `secondOffset` and has the length
 * of the first vector. The caller supplies finite coordinates and a valid offset and window.
 * Ordinary binary64 sums can overflow or lose subnormal terms. Takes O(n) time and O(1) space.
 */
export function uncheckedSquaredEuclideanDistance(
  first: NumericVector,
  second: NumericVector,
  secondOffset = 0,
): number {
  let total = 0

  for (let index = 0; index < first.length; index += 1) {
    const difference = first[index] - second[secondOffset + index]

    total += difference * difference
  }

  return total
}

/**
 * Straight-line distance between two planar points. The caller supplies finite coordinates.
 * Takes O(1) time and space.
 */
export function uncheckedEuclideanDistance2D(firstX: number, firstY: number, secondX: number, secondY: number): number {
  return Math.hypot(firstX - secondX, firstY - secondY)
}

/**
 * Sum squared differences between two planar points. The caller supplies finite coordinates.
 * Ordinary binary64 sums can overflow or lose subnormal terms. Takes O(1) time and space.
 */
export function uncheckedSquaredEuclideanDistance2D(
  firstX: number,
  firstY: number,
  secondX: number,
  secondY: number,
): number {
  const differenceX = firstX - secondX
  const differenceY = firstY - secondY

  return differenceX * differenceX + differenceY * differenceY
}

function squaredDifferences(first: NumericVector, second: NumericVector): readonly [number, number] {
  return scaledSumOfSquares(first.length, (index) => first[index] - second[index])
}

/**
 * The straight-line length between two vectors. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION` or `NON_FINITE_COORDINATE`.
 */
export function euclideanDistance(first: NumericVector, second: NumericVector): number {
  assertFiniteVectors(first, second)

  if (first.length === 2) {
    return uncheckedEuclideanDistance2D(first[0], first[1], second[0], second[1])
  }

  const [scale, squares] = squaredDifferences(first, second)

  return scale * Math.sqrt(squares)
}

/**
 * Sum the squared coordinate differences. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION` or `NON_FINITE_COORDINATE`.
 */
export function squaredEuclideanDistance(first: NumericVector, second: NumericVector): number {
  assertFiniteVectors(first, second)
  const [scale, squares] = squaredDifferences(first, second)

  return scale * (scale * squares)
}

/**
 * Average the squared coordinate differences. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION` or `NON_FINITE_COORDINATE`.
 */
export function meanSquaredError(first: NumericVector, second: NumericVector): number {
  assertFiniteVectors(first, second)
  const [scale, squares] = squaredDifferences(first, second)

  return scale * (scale * (squares / first.length))
}
