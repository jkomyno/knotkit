import { DistanceInvalidInputError } from './errors'

/** A dense numeric array or typed array. */
export type NumericVector = ArrayLike<number>

export function assertSameDimension(first: NumericVector, second: NumericVector): void {
  if (!Number.isSafeInteger(first.length) || first.length <= 0 || first.length !== second.length) {
    throw new DistanceInvalidInputError('INVALID_DIMENSION', 'Both vectors must have the same positive dimension.')
  }
}

export function assertFiniteVectors(first: NumericVector, second: NumericVector): void {
  assertSameDimension(first, second)

  for (let index = 0; index < first.length; index += 1) {
    if (!Number.isFinite(first[index]) || !Number.isFinite(second[index])) {
      throw new DistanceInvalidInputError('NON_FINITE_COORDINATE', `Both coordinates at index ${index} must be finite.`)
    }
  }
}

/** Represent the sum of squares as scale² × squares without squaring raw coordinates. */
export function scaledSumOfSquares(
  length: number,
  coordinate: (index: number) => number,
): readonly [scale: number, squares: number] {
  let scale = 0
  let squares = 0

  for (let index = 0; index < length; index += 1) {
    const magnitude = Math.abs(coordinate(index))

    if (magnitude === Infinity) {
      return [Infinity, 1]
    }

    if (magnitude > scale) {
      squares = 1 + squares * (scale / magnitude) ** 2
      scale = magnitude
    } else if (magnitude > 0) {
      squares += (magnitude / scale) ** 2
    }
  }

  return [scale, squares]
}
