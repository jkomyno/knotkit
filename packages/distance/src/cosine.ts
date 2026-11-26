import { DistanceInvalidInputError } from './errors'
import { assertFiniteVectors, type NumericVector, scaledSumOfSquares } from './vector'

function cosineParts(first: NumericVector, second: NumericVector) {
  assertFiniteVectors(first, second)
  let firstScale = 0
  let secondScale = 0

  for (let index = 0; index < first.length; index += 1) {
    firstScale = Math.max(firstScale, Math.abs(first[index]))
    secondScale = Math.max(secondScale, Math.abs(second[index]))
  }

  if (firstScale === 0 || secondScale === 0) {
    throw new DistanceInvalidInputError('ZERO_VECTOR', 'Cosine comparisons require two nonzero vectors.')
  }

  let firstSquares = 0
  let secondSquares = 0
  let dot = 0

  for (let index = 0; index < first.length; index += 1) {
    const a = first[index] / firstScale
    const b = second[index] / secondScale

    firstSquares += a * a
    secondSquares += b * b
    dot += a * b
  }

  return { firstScale, secondScale, firstNorm: Math.sqrt(firstSquares), secondNorm: Math.sqrt(secondSquares), dot }
}

/**
 * The cosine of the angle between nonzero vectors, in [-1, 1]. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION`, `NON_FINITE_COORDINATE`, or `ZERO_VECTOR`.
 */
export function cosineSimilarity(first: NumericVector, second: NumericVector): number {
  const { firstNorm, secondNorm, dot } = cosineParts(first, second)

  return Math.max(-1, Math.min(1, dot / (firstNorm * secondNorm)))
}

/**
 * One minus cosine similarity, in [0, 2]. Takes O(n) time and O(1) space.
 * @throws {DistanceInvalidInputError} With `INVALID_DIMENSION`, `NON_FINITE_COORDINATE`, or `ZERO_VECTOR`.
 */
export function cosineDistance(first: NumericVector, second: NumericVector): number {
  const { firstScale, secondScale, firstNorm, secondNorm } = cosineParts(first, second)
  // For unit vectors, half the squared difference avoids cancellation near cosine similarity one.
  const [scale, squares] = scaledSumOfSquares(
    first.length,
    (index) => first[index] / firstScale / firstNorm - second[index] / secondScale / secondNorm,
  )

  return Math.min(2, scale * (scale * (squares / 2)))
}
