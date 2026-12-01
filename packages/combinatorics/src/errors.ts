import { InvalidInputError } from 'knotkit/errors'

/** Machine-readable input errors emitted by `knotkit/combinatorics`. */
export const COMBINATORICS_INVALID_INPUT_ERROR_CODES = [
  'INVALID_COUNT',
  'COUNT_TOO_LARGE',
  'INVALID_COMBINATION',
  'INVALID_PERMUTATION',
  'INVALID_TUPLE',
] as const

/** Every machine-readable error code emitted by `knotkit/combinatorics`. */
export const COMBINATORICS_ERROR_CODES: typeof COMBINATORICS_INVALID_INPUT_ERROR_CODES =
  COMBINATORICS_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `knotkit/combinatorics`. */
export type CombinatoricsInvalidInputErrorCode = (typeof COMBINATORICS_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/combinatorics`. */
export type CombinatoricsErrorCode = CombinatoricsInvalidInputErrorCode

/** Thrown when a count is outside the supported domain or an array is not a combination, a permutation, or a tuple. */
export class CombinatoricsInvalidInputError extends InvalidInputError<CombinatoricsInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/combinatorics' as const
}
