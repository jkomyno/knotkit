import { InvalidInputError } from 'knotkit/errors'

export const DISTANCE_INVALID_INPUT_ERROR_CODES = [
  'INVALID_DIMENSION',
  'NON_FINITE_COORDINATE',
  'ZERO_VECTOR',
  'INVALID_PROBABILITIES',
  'INVALID_MAX_DISTANCE',
  'UNEQUAL_STRING_LENGTHS',
  'INVALID_EDIT_COST',
] as const

export type DistanceInvalidInputErrorCode = (typeof DISTANCE_INVALID_INPUT_ERROR_CODES)[number]
export type DistanceErrorCode = DistanceInvalidInputErrorCode
export const DISTANCE_ERROR_CODES: readonly DistanceErrorCode[] = [...DISTANCE_INVALID_INPUT_ERROR_CODES]

export class DistanceInvalidInputError extends InvalidInputError<DistanceInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/distance' as const
}
