import { InvalidInputError } from '@knotkit/errors'

export const NEAREST_NEIGHBORS_INVALID_INPUT_ERROR_CODES = [
  'INVALID_VECTORS',
  'INVALID_OPTIONS',
  'INVALID_QUERY',
  'INDEX_CLOSED',
  'INCOMPLETE_IO',
] as const

export type NearestNeighborsInvalidInputErrorCode = (typeof NEAREST_NEIGHBORS_INVALID_INPUT_ERROR_CODES)[number]
export type NearestNeighborsErrorCode = NearestNeighborsInvalidInputErrorCode

export const NEAREST_NEIGHBORS_ERROR_CODES: readonly NearestNeighborsErrorCode[] = [
  ...NEAREST_NEIGHBORS_INVALID_INPUT_ERROR_CODES,
]

export class NearestNeighborsInvalidInputError extends InvalidInputError<NearestNeighborsInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-nearest-neighbors' as const
}

export function invalidOptions(message: string): NearestNeighborsInvalidInputError {
  return new NearestNeighborsInvalidInputError('INVALID_OPTIONS', message)
}
