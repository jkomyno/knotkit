import { DiverseSubsetSelectionInvalidInputError } from './errors'
import { subtractProjection } from './subtract-projection'

const MINIMUM_RESIDUAL_LENGTH = 1e-10
const MINIMUM_SQUARED_RESIDUAL = MINIMUM_RESIDUAL_LENGTH ** 2

export interface Candidate {
  readonly features: readonly number[] | Float32Array | Float64Array
  readonly quality: number
}

export interface DeterminantSubset {
  /** Candidate indices in selection order. */
  readonly indices: readonly number[]
  readonly logDeterminant: number
}

function unitFeatures(candidate: Candidate, dimensions: number, index: number): Float64Array {
  const { features, quality } = candidate

  if (!Number.isFinite(quality) || quality < 0 || dimensions === 0 || features.length !== dimensions) {
    throw new DiverseSubsetSelectionInvalidInputError(
      'INVALID_CANDIDATE',
      `Candidate ${index} must have finite nonnegative quality and a nonempty feature vector matching the pool dimension.`,
    )
  }

  const unit = Float64Array.from(features)

  let scale = 0

  for (const coordinate of unit) {
    scale = Math.max(scale, Math.abs(coordinate))
  }

  if (scale === 0 || !Number.isFinite(scale)) {
    throw new DiverseSubsetSelectionInvalidInputError(
      'INVALID_CANDIDATE',
      `Candidate ${index} must have finite, nonzero features.`,
    )
  }

  let squaredLength = 0

  for (let coordinate = 0; coordinate < dimensions; coordinate += 1) {
    unit[coordinate] /= scale
    squaredLength += unit[coordinate] ** 2
  }

  const length = Math.sqrt(squaredLength)

  for (let coordinate = 0; coordinate < dimensions; coordinate += 1) {
    unit[coordinate] /= length
  }

  return unit
}

/**
 * Select a size-`subsetSize` set by repeatedly maximizing the next log-determinant gain.
 * Features are normalized on a copy. Lower input indices win equal computed gains.
 * A unit feature with residual length at most 1e-10 contributes no usable direction.
 * Takes O(n d k + n r) time and O(n d) extra space, where r pivots fail the rank check after
 * re-orthogonalization. The empty set has log determinant zero.
 *
 * @throws {DiverseSubsetSelectionInvalidInputError} With `INVALID_SUBSET_SIZE` for an out-of-range size,
 * `INVALID_CANDIDATE` for malformed feature vectors or qualities, or `INSUFFICIENT_RANK` when the
 * positive-quality candidates do not supply enough numerically independent directions.
 */
export function greedyDeterminantSubset(candidates: readonly Candidate[], subsetSize: number): DeterminantSubset {
  if (!Number.isInteger(subsetSize) || subsetSize < 0 || subsetSize > candidates.length) {
    throw new DiverseSubsetSelectionInvalidInputError(
      'INVALID_SUBSET_SIZE',
      `Subset size must be an integer from zero through ${candidates.length}.`,
    )
  }

  if (subsetSize === 0) {
    return { indices: [], logDeterminant: 0 }
  }

  const dimensions = candidates[0].features.length
  const residuals = candidates.map((candidate, index) => unitFeatures(candidate, dimensions, index))
  const logQualities = Float64Array.from(candidates, ({ quality }) => Math.log(quality))
  const squaredNorms = new Float64Array(candidates.length).fill(1)
  const indices: number[] = []
  const directions: Float64Array[] = []

  let logDeterminant = 0

  while (indices.length < subsetSize) {
    let bestIndex = -1
    let bestGain = -Infinity

    for (let index = 0; index < candidates.length; index += 1) {
      if (squaredNorms[index] > MINIMUM_SQUARED_RESIDUAL) {
        const gain = logQualities[index] + Math.log(squaredNorms[index])

        if (gain > bestGain) {
          bestIndex = index
          bestGain = gain
        }
      }
    }

    if (bestIndex < 0) {
      throw new DiverseSubsetSelectionInvalidInputError(
        'INSUFFICIENT_RANK',
        `Found ${indices.length} independent directions for a subset of size ${subsetSize}.`,
      )
    }

    const direction = residuals[bestIndex]

    let squaredLength = squaredNorms[bestIndex]
    squaredNorms[bestIndex] = 0

    // Normalizing a small residual can amplify leakage into the selected span.
    for (const prior of directions) {
      squaredLength = subtractProjection(direction, prior)
    }

    if (squaredLength <= MINIMUM_SQUARED_RESIDUAL) {
      continue
    }

    indices.push(bestIndex)
    logDeterminant += logQualities[bestIndex] + Math.log(squaredLength)

    if (indices.length === subsetSize) {
      break
    }

    const length = Math.sqrt(squaredLength)

    for (let coordinate = 0; coordinate < dimensions; coordinate += 1) {
      direction[coordinate] /= length
    }

    directions.push(direction)

    for (let index = 0; index < candidates.length; index += 1) {
      if (squaredNorms[index] > MINIMUM_SQUARED_RESIDUAL && logQualities[index] > -Infinity) {
        squaredNorms[index] = subtractProjection(residuals[index], direction)
      }
    }
  }

  return { indices, logDeterminant }
}
