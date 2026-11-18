import { NearestNeighborsInvalidInputError, invalidOptions } from './errors'
import type { Vector } from './search'

const MAX_UINT32 = 0xffff_ffff
const ADC_RESIDUAL_HEADROOM = 8
const DEFAULT_SEARCH_WIDTH = 32

export function assertVector(vector: Vector, dimensions: number, code: 'INVALID_QUERY' | 'INVALID_VECTORS'): void {
  if (vector?.length !== dimensions) {
    throw new NearestNeighborsInvalidInputError(code, `Expected a vector of dimension ${dimensions}`)
  }

  const limit = Math.sqrt(Number.MAX_VALUE / dimensions) / ADC_RESIDUAL_HEADROOM
  for (let i = 0; i < dimensions; i += 1) {
    if (!Number.isFinite(vector[i]) || Math.abs(vector[i]) > limit) {
      throw new NearestNeighborsInvalidInputError(
        code,
        `Coordinate ${i} must be finite with magnitude at most ${limit}`,
      )
    }
  }
}

export function corpusDimensions(vectors: readonly Vector[]): number {
  const dimensions = vectors[0]?.length ?? 0
  if (!Number.isSafeInteger(dimensions) || dimensions < 1) {
    throw new NearestNeighborsInvalidInputError(
      'INVALID_VECTORS',
      'Provide at least one vector with at least one coordinate',
    )
  }
  for (const vector of vectors) {
    assertVector(vector, dimensions, 'INVALID_VECTORS')
  }
  return dimensions
}

export function assertK(k: number): void {
  if (!Number.isSafeInteger(k) || k < 0) {
    throw invalidOptions('k must be a nonnegative safe integer')
  }
}

export function isSeed(seed: number): boolean {
  return Number.isInteger(seed) && seed >= 0 && seed <= MAX_UINT32
}

export function defaultSearchWidth(k: number, size: number): number {
  return Math.max(DEFAULT_SEARCH_WIDTH, Math.min(k, size))
}

export function minimumSearchWidth(k: number, size: number): number {
  return Math.max(1, Math.min(k, size))
}
